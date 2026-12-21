"""Copia los buckets de Storage de autopartco-dev al proyecto nuevo (T3 de docs/backlog/PLAN-migracion-us-east-1.md).

Lo ejecuta la persona, no un agente. Solo usa la biblioteca estándar de Python. Lee del entorno, sin imprimirlas:
  SRC_URL  https://<ref-origen>.supabase.co     SRC_KEY  llave secreta (service_role o sb_secret_...) del origen
  DST_URL  https://<ref-destino>.supabase.co    DST_KEY  llave secreta del destino

  python tools/migration/copy-storage.py            copia lo que falte o tenga otro tamaño y compara al final
  python tools/migration/copy-storage.py --check    solo compara (no copia nada)

Crea en el destino los buckets que falten con la misma configuración (public, file_size_limit, allowed_mime_types),
conserva rutas y content-type, usa 8 hilos y 4 intentos por objeto. Repetirlo copia solo el delta. Nunca borra.
"""

from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

THREADS = 8
ATTEMPTS = 4
PAGE = 1000


class Project:
    def __init__(self, url_var: str, key_var: str) -> None:
        url = os.environ.get(url_var, "").strip().rstrip("/")
        # Quita lo que añade la terminal al pegar (marcas de pegado, espacios, \r).
        key = re.sub(r"\x1b\[20[01]~|\s", "", os.environ.get(key_var, ""))
        local = url.startswith(("http://127.0.0.1", "http://localhost"))  # solo para pruebas
        if not (url.startswith("https://") or local) or not key:
            sys.exit(f"Define {url_var} (https://<ref>.supabase.co) y {key_var} (llave secreta)")
        self.base = url + "/storage/v1"
        self.host = urllib.parse.urlparse(url).netloc
        # Llaves nuevas (sb_secret_...): solo en apikey; el gateway emite el JWT. Llaves JWT antiguas: también Bearer.
        self.kind = ("sb_secret" if key.startswith("sb_secret_") else "sb_publishable (no sirve: usa la secret)"
                     if key.startswith("sb_publishable_") else "JWT" if key.count(".") == 2 and key.startswith("eyJ")
                     else f"desconocido ({len(key)} caracteres)")
        self.headers = {"apikey": key}
        if not key.startswith("sb_"):
            self.headers["Authorization"] = "Bearer " + key

    def request(self, method: str, path: str, body: bytes | None = None, headers: dict | None = None,
                timeout: int = 120) -> bytes:
        req = urllib.request.Request(self.base + path, data=body, method=method, headers={**self.headers, **(headers or {})})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.read()

    def json(self, method: str, path: str, payload: object | None = None):
        body = None if payload is None else json.dumps(payload).encode()
        raw = self.request(method, path, body, {"Content-Type": "application/json"} if body else None)
        return json.loads(raw or b"null")

    def buckets(self) -> dict[str, dict]:
        return {b["id"]: b for b in self.json("GET", "/bucket")}

    def objects(self, bucket: str) -> dict[str, tuple[int, str]]:
        """Ruta -> (tamaño, content-type), recorriendo carpetas."""
        found: dict[str, tuple[int, str]] = {}
        pending = [""]
        while pending:
            prefix = pending.pop()
            offset = 0
            while True:
                page = self.json("POST", f"/object/list/{q(bucket)}",
                                 {"prefix": prefix, "limit": PAGE, "offset": offset,
                                  "sortBy": {"column": "name", "order": "asc"}})
                for item in page:
                    path = f"{prefix}/{item['name']}" if prefix else item["name"]
                    if item.get("id") is None:  # carpeta
                        pending.append(path)
                    else:
                        meta = item.get("metadata") or {}
                        found[path] = (int(meta.get("size") or 0), meta.get("mimetype") or "application/octet-stream")
                if len(page) < PAGE:
                    break
                offset += PAGE
        return found


def q(path: str) -> str:
    return urllib.parse.quote(path, safe="/")


def copy_one(src: Project, dst: Project, bucket: str, path: str, mime: str) -> int:
    for attempt in range(1, ATTEMPTS + 1):
        try:
            data = src.request("GET", f"/object/{q(bucket)}/{q(path)}")
            dst.request("POST", f"/object/{q(bucket)}/{q(path)}", data,
                        {"Content-Type": mime, "x-upsert": "true", "Cache-Control": "max-age=3600"})
            return len(data)
        except (urllib.error.URLError, TimeoutError, ConnectionError) as exc:
            if attempt == ATTEMPTS:
                raise RuntimeError(f"{bucket}/{path}: {describe(exc)}") from None
            time.sleep(2 ** attempt)
    return 0


def describe(exc: Exception) -> str:
    if isinstance(exc, urllib.error.HTTPError):
        return f"HTTP {exc.code} {exc.read()[:200].decode(errors='replace')}"
    return str(exc)[:200]


def ensure_bucket(dst: Project, conf: dict, existing: dict[str, dict]) -> None:
    wanted = {"public": conf.get("public", False), "file_size_limit": conf.get("file_size_limit"),
              "allowed_mime_types": conf.get("allowed_mime_types")}
    if conf["id"] not in existing:
        dst.json("POST", "/bucket", {"id": conf["id"], "name": conf["name"], **wanted})
        print(f"  bucket {conf['id']}: creado")
    else:
        dst.json("PUT", f"/bucket/{q(conf['id'])}", {"id": conf["id"], **wanted})


def main() -> int:
    check_only = "--check" in sys.argv[1:]
    src, dst = Project("SRC_URL", "SRC_KEY"), Project("DST_URL", "DST_KEY")
    if src.host == dst.host:
        sys.exit("Origen y destino son el mismo proyecto")
    print(f"Origen:  {src.host}  llave {src.kind}\nDestino: {dst.host}  llave {dst.kind}")
    listed = {}
    for name, project in (("origen", src), ("destino", dst)):
        try:
            listed[name] = project.buckets()
        except urllib.error.HTTPError as exc:
            sys.exit(f"No se pudieron listar los buckets del {name}: {describe(exc)} (¿llave secreta de ese proyecto?)")
    src_buckets, dst_buckets = listed["origen"], listed["destino"]

    ok = True
    for bucket_id, conf in sorted(src_buckets.items()):
        if not check_only:
            ensure_bucket(dst, conf, dst_buckets)
        src_objs = src.objects(bucket_id)
        dst_objs = dst.objects(bucket_id) if (bucket_id in dst_buckets or not check_only) else {}
        todo = [(p, mime) for p, (size, mime) in src_objs.items() if dst_objs.get(p, (None,))[0] != size]
        print(f"  bucket {bucket_id}: {len(src_objs)} en origen, {len(dst_objs)} en destino, {len(todo)} por copiar")
        if todo and not check_only:
            done = failed = 0
            copied_bytes = 0
            with ThreadPoolExecutor(THREADS) as pool:
                futures = [pool.submit(copy_one, src, dst, bucket_id, p, mime) for p, mime in todo]
                for fut in as_completed(futures):
                    try:
                        copied_bytes += fut.result()
                        done += 1
                    except RuntimeError as exc:
                        failed += 1
                        print(f"    ERROR {exc}")
                    if (done + failed) % 500 == 0:
                        print(f"    {done + failed}/{len(todo)}")
            print(f"    copiados {done} ({copied_bytes / 1e6:.1f} MB), fallidos {failed}")
            dst_objs = dst.objects(bucket_id)
        src_n, src_b = len(src_objs), sum(s for s, _ in src_objs.values())
        dst_n, dst_b = len(dst_objs), sum(s for s, _ in dst_objs.values())
        same = src_n == dst_n and src_b == dst_b
        ok &= same
        print(f"  bucket {bucket_id}: origen {src_n} obj / {src_b / 1e6:.1f} MB, destino {dst_n} obj / {dst_b / 1e6:.1f} MB "
              f"-> {'OK' if same else 'DISTINTO'}")
    print("OK: buckets iguales" if ok else "HAY DIFERENCIAS: vuelve a ejecutar para copiar el delta")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
