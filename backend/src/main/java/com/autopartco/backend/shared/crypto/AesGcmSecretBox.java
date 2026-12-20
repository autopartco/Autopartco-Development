package com.autopartco.backend.shared.crypto;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

import javax.crypto.Cipher;
import javax.crypto.KDF;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.HKDFParameterSpec;
import javax.crypto.spec.SecretKeySpec;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * AES-256-GCM con una clave por propósito: HKDF-SHA256 sobre la clave maestra, con el propósito en {@code info}.
 * Formato: {@code [versión de la clave maestra: 1 byte][nonce: 12 bytes][cifrado + etiqueta de 16 bytes]}. La versión
 * va también en el AAD, así que cambiarla rompe la etiqueta.
 */
@Component
@EnableConfigurationProperties(CryptoProperties.class)
public class AesGcmSecretBox implements SecretBox {
    private static final Pattern PURPOSE = Pattern.compile("[a-z0-9]+(-[a-z0-9]+)*");
    private static final byte[] SALT = "autopartco/secretbox/v1".getBytes(StandardCharsets.UTF_8);
    private static final int KEY_BYTES = 32;
    private static final int NONCE_BYTES = 12;
    private static final int TAG_BITS = 128;
    private static final int HEADER_BYTES = 1 + NONCE_BYTES;

    private final SecureRandom random = new SecureRandom();
    private final Map<Integer, byte[]> masterKeys;
    private final Integer currentVersion;
    private final Map<String, SecretKey> derived = new ConcurrentHashMap<>();

    public AesGcmSecretBox(CryptoProperties properties) {
        Map<Integer, byte[]> keys = new HashMap<>();
        Integer current = null;
        if (hasText(properties.masterKey())) {
            current = put(keys, properties.masterKey(), "APP_MASTER_KEY");
        }
        if (hasText(properties.previousMasterKey())) {
            int previous = put(keys, properties.previousMasterKey(), "APP_MASTER_KEY_PREVIOUS");
            if (current != null && previous == current) {
                throw new IllegalStateException("APP_MASTER_KEY_PREVIOUS debe tener otra versión que APP_MASTER_KEY.");
            }
        }
        this.masterKeys = Map.copyOf(keys);
        this.currentVersion = current;
    }

    @Override
    public byte[] seal(String purpose, byte[] plaintext, byte[] aad) {
        checkPurpose(purpose);
        Objects.requireNonNull(plaintext, "plaintext");
        Objects.requireNonNull(aad, "aad");
        if (currentVersion == null) {
            throw new SecretBoxException("APP_MASTER_KEY no está configurada.");
        }
        byte[] out = new byte[HEADER_BYTES + plaintext.length + TAG_BITS / 8];
        out[0] = (byte) (int) currentVersion;
        byte[] nonce = new byte[NONCE_BYTES];
        random.nextBytes(nonce);
        System.arraycopy(nonce, 0, out, 1, NONCE_BYTES);
        try {
            Cipher cipher = cipher(Cipher.ENCRYPT_MODE, currentVersion, purpose, nonce, out[0], aad);
            cipher.doFinal(plaintext, 0, plaintext.length, out, HEADER_BYTES);
            return out;
        } catch (GeneralSecurityException e) {
            throw new SecretBoxException("No se pudo cerrar el secreto.", e);
        }
    }

    @Override
    public byte[] open(String purpose, byte[] sealed, byte[] aad) {
        checkPurpose(purpose);
        Objects.requireNonNull(aad, "aad");
        if (sealed == null || sealed.length < HEADER_BYTES + TAG_BITS / 8) {
            throw new SecretBoxException("Secreto con formato inválido.");
        }
        int version = Byte.toUnsignedInt(sealed[0]);
        if (!masterKeys.containsKey(version)) {
            throw new SecretBoxException("No hay clave maestra con la versión del secreto.");
        }
        byte[] nonce = Arrays.copyOfRange(sealed, 1, HEADER_BYTES);
        try {
            Cipher cipher = cipher(Cipher.DECRYPT_MODE, version, purpose, nonce, sealed[0], aad);
            return cipher.doFinal(sealed, HEADER_BYTES, sealed.length - HEADER_BYTES);
        } catch (GeneralSecurityException e) {
            // Etiqueta inválida: otro propósito, otro AAD o datos alterados. No se distingue a propósito.
            throw new SecretBoxException("No se pudo abrir el secreto.");
        }
    }

    /** Versión con la que {@link #seal} cierra ahora; vacía si no hay clave. Sirve para recifrar tras rotar. */
    public java.util.OptionalInt currentVersion() {
        return currentVersion == null ? java.util.OptionalInt.empty() : java.util.OptionalInt.of(currentVersion);
    }

    /** Versión de la clave maestra con la que se cerró {@code sealed}. */
    public static int versionOf(byte[] sealed) {
        if (sealed == null || sealed.length == 0) {
            throw new SecretBoxException("Secreto con formato inválido.");
        }
        return Byte.toUnsignedInt(sealed[0]);
    }

    private Cipher cipher(int mode, int version, String purpose, byte[] nonce, byte header, byte[] aad)
            throws GeneralSecurityException {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(mode, key(version, purpose), new GCMParameterSpec(TAG_BITS, nonce));
        cipher.updateAAD(new byte[] {header});
        cipher.updateAAD(aad);
        return cipher;
    }

    private SecretKey key(int version, String purpose) {
        return derived.computeIfAbsent(version + "/" + purpose, ignored -> derive(masterKeys.get(version), purpose));
    }

    private static SecretKey derive(byte[] master, String purpose) {
        try {
            KDF hkdf = KDF.getInstance("HKDF-SHA256");
            HKDFParameterSpec spec = HKDFParameterSpec.ofExtract()
                    .addIKM(master)
                    .addSalt(SALT)
                    .thenExpand(("autopartco/" + purpose).getBytes(StandardCharsets.UTF_8), KEY_BYTES);
            byte[] key = hkdf.deriveData(spec);
            try {
                return new SecretKeySpec(key, "AES");
            } finally {
                Arrays.fill(key, (byte) 0);
            }
        } catch (GeneralSecurityException e) {
            throw new SecretBoxException("No se pudo derivar la clave del propósito.", e);
        }
    }

    private static int put(Map<Integer, byte[]> keys, String value, String name) {
        int colon = value.indexOf(':');
        if (colon <= 0) {
            throw new IllegalStateException(name + " debe tener el formato <versión>:<base64 de 32 bytes>.");
        }
        int version;
        byte[] key;
        try {
            version = Integer.parseInt(value.substring(0, colon).trim());
            key = Base64.getDecoder().decode(value.substring(colon + 1).trim());
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException(name + " debe tener el formato <versión>:<base64 de 32 bytes>.");
        }
        if (version < 1 || version > 255) {
            throw new IllegalStateException(name + ": la versión va de 1 a 255.");
        }
        if (key.length != KEY_BYTES) {
            throw new IllegalStateException(name + ": la clave debe tener 32 bytes.");
        }
        keys.put(version, key);
        return version;
    }

    private static void checkPurpose(String purpose) {
        if (purpose == null || purpose.length() > 40 || !PURPOSE.matcher(purpose).matches()) {
            throw new IllegalArgumentException("Propósito inválido: minúsculas, dígitos y guiones, hasta 40 caracteres.");
        }
    }

    private static boolean hasText(String value) {
        return value != null && !value.isBlank();
    }
}
