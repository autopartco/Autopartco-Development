package com.autopartco.backend.support;

import java.lang.reflect.AnnotatedElement;
import java.lang.reflect.RecordComponent;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.jspecify.annotations.Nullable;

import com.fasterxml.jackson.annotation.JsonInclude;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/**
 * Deja la especificación de springdoc (generada con {@code springdoc.use-fqn=true}) lista para versionar (ADR 0013).
 * <ol>
 * <li><b>Nombres</b>: cada esquema usa el nombre corto de su clase, con las clases contenedoras delante
 * ({@code SearchResponse.Item} → {@code SearchResponseItem}). Si dos clases distintas quedan con el mismo nombre, se
 * antepone el último segmento de su paquete; si aun así chocan, falla. Así dos DTO homónimos nunca se mezclan.</li>
 * <li><b>Obligatorios y nulos</b>: en un {@code record}, cada componente es obligatorio y no nulo salvo que lleve
 * {@link Nullable} (obligatorio y anulable; en esquemas que solo son cuerpo de petición, opcional y anulable) o {@code @JsonInclude} distinto de {@code ALWAYS} (opcional).</li>
 * </ol>
 */
public final class OpenApiNormalizer {
    private static final String REF = "#/components/schemas/";
    /** Paquete en minúsculas y clases anidadas separadas por punto; en genéricos el siguiente tipo empieza en mayúscula. */
    private static final String SEGMENT = "[A-Z](?:(?!(?:Com|Java|Org)\\.)[A-Za-z0-9_])*";
    private static final Pattern CLASS = Pattern.compile(
            "((?:[Cc]om|[Jj]ava|[Oo]rg)\\.(?:[a-z0-9_]+\\.)+)(" + SEGMENT + "(?:\\." + SEGMENT + ")*)");
    private static final JsonNodeFactory NODES = JsonNodeFactory.instance;

    private OpenApiNormalizer() {
    }

    public static void normalize(ObjectNode spec) {
        ObjectNode schemas = (ObjectNode) spec.path("components").path("schemas");
        if (schemas.isMissingNode()) {
            return;
        }
        Map<String, List<Class<?>>> parsed = new LinkedHashMap<>();
        for (String name : schemas.propertyNames()) {
            parsed.put(name, classes(name));
        }
        Map<Class<?>, String> shortNames = shortNames(parsed.values());
        Map<String, String> renames = new HashMap<>();
        Map<String, String> owners = new HashMap<>();
        for (Map.Entry<String, List<Class<?>>> entry : parsed.entrySet()) {
            StringBuilder name = new StringBuilder();
            entry.getValue().forEach(type -> name.append(shortNames.get(type)));
            String previous = owners.putIfAbsent(name.toString(), entry.getKey());
            if (previous != null) {
                throw new IllegalStateException("Dos esquemas quedan con el nombre " + name + ": " + previous + " y "
                        + entry.getKey() + ". Dales nombres distintos.");
            }
            renames.put(entry.getKey(), name.toString());
        }
        java.util.Set<String> requestOnly = reachable(spec, schemas, "requestBody");
        requestOnly.removeAll(reachable(spec, schemas, "responses"));
        TreeMap<String, JsonNode> renamed = new TreeMap<>();
        for (Map.Entry<String, List<Class<?>>> entry : parsed.entrySet()) {
            ObjectNode schema = (ObjectNode) schemas.get(entry.getKey());
            requiredAndNullable(schema, entry.getValue().getFirst(), requestOnly.contains(entry.getKey()));
            renamed.put(renames.get(entry.getKey()), schema);
        }
        schemas.removeAll();
        renamed.forEach(schemas::set);
        rewriteRefs(spec, renames);
    }

    private static List<Class<?>> classes(String schemaName) {
        Matcher matcher = CLASS.matcher(schemaName);
        List<Class<?>> types = new ArrayList<>();
        int end = 0;
        while (matcher.find()) {
            if (matcher.start() != end) {
                throw new IllegalStateException("Nombre de esquema inesperado: " + schemaName);
            }
            String pkg = matcher.group(1);
            String binary = Character.toLowerCase(pkg.charAt(0)) + pkg.substring(1) + matcher.group(2).replace('.', '$');
            try {
                types.add(Class.forName(binary, false, OpenApiNormalizer.class.getClassLoader()));
            } catch (ClassNotFoundException e) {
                throw new IllegalStateException("Clase del esquema no encontrada: " + binary, e);
            }
            end = matcher.end();
        }
        if (types.isEmpty() || end != schemaName.length()) {
            throw new IllegalStateException("Nombre de esquema inesperado: " + schemaName);
        }
        return types;
    }

    private static Map<Class<?>, String> shortNames(Iterable<List<Class<?>>> all) {
        Map<String, List<Class<?>>> bySimple = new HashMap<>();
        for (List<Class<?>> types : all) {
            for (Class<?> type : types) {
                List<Class<?>> same = bySimple.computeIfAbsent(nested(type), k -> new ArrayList<>());
                if (!same.contains(type)) {
                    same.add(type);
                }
            }
        }
        Map<Class<?>, String> names = new HashMap<>();
        bySimple.forEach((simple, types) -> {
            for (Class<?> type : types) {
                names.put(type, types.size() == 1 ? simple : capitalize(lastPackageSegment(type)) + simple);
            }
        });
        return names;
    }

    private static String nested(Class<?> type) {
        StringBuilder name = new StringBuilder(type.getSimpleName());
        for (Class<?> outer = type.getEnclosingClass(); outer != null; outer = outer.getEnclosingClass()) {
            name.insert(0, outer.getSimpleName());
        }
        return name.toString();
    }

    private static String lastPackageSegment(Class<?> type) {
        String pkg = type.getPackageName();
        String last = pkg.substring(pkg.lastIndexOf('.') + 1);
        return "internal".equals(last) || "web".equals(last) || "api".equals(last)
                ? lastPackageSegment(pkg.substring(0, pkg.lastIndexOf('.')))
                : last;
    }

    private static String lastPackageSegment(String pkg) {
        return pkg.substring(pkg.lastIndexOf('.') + 1);
    }

    private static String capitalize(String text) {
        return Character.toUpperCase(text.charAt(0)) + text.substring(1);
    }

    /** Esquemas alcanzables desde los {@code requestBody} o las {@code responses} de las operaciones. */
    private static java.util.Set<String> reachable(ObjectNode spec, ObjectNode schemas, String section) {
        java.util.Set<String> found = new java.util.HashSet<>();
        java.util.ArrayDeque<JsonNode> pending = new java.util.ArrayDeque<>();
        for (JsonNode path : spec.path("paths")) {
            for (JsonNode operation : path) {
                if (operation.has(section)) {
                    pending.add(operation.get(section));
                }
            }
        }
        while (!pending.isEmpty()) {
            JsonNode node = pending.poll();
            if (node instanceof ObjectNode object) {
                JsonNode ref = object.get("$ref");
                if (ref != null && ref.isString() && ref.asString().startsWith(REF)) {
                    String name = ref.asString().substring(REF.length());
                    if (found.add(name) && schemas.has(name)) {
                        pending.add(schemas.get(name));
                    }
                }
                object.forEach(pending::add);
            } else if (node instanceof ArrayNode array) {
                array.forEach(pending::add);
            }
        }
        return found;
    }

    private static void requiredAndNullable(ObjectNode schema, Class<?> type, boolean requestOnly) {
        if (!type.isRecord() || !(schema.get("properties") instanceof ObjectNode properties)) {
            return;
        }
        // Solo los componentes son JSON: los isX()/getX() de validación (@AssertTrue…) no son campos.
        java.util.Set<String> components = new java.util.HashSet<>();
        for (RecordComponent component : type.getRecordComponents()) {
            components.add(component.getName());
        }
        for (String name : new ArrayList<>(properties.propertyNames())) {
            if (!components.contains(name)) {
                properties.remove(name);
            }
        }
        List<String> required = new ArrayList<>();
        if (schema.get("required") instanceof ArrayNode existing) {
            existing.forEach(node -> {
                if (components.contains(node.asString())) {
                    required.add(node.asString());
                }
            });
        }
        for (RecordComponent component : type.getRecordComponents()) {
            String name = component.getName();
            if (!(properties.get(name) instanceof ObjectNode property)) {
                continue;
            }
            if (omittedWhenEmpty(component)) {
                required.remove(name);
                continue;
            }
            boolean nullable = nullable(component);
            if (nullable && requestOnly) {
                // En una petición, @Nullable es «el cliente puede omitirlo»: opcional y anulable.
                required.remove(name);
            } else if (!required.contains(name)) {
                required.add(name);
            }
            if (nullable) {
                properties.set(name, nullableOf(property));
            }
        }
        ArrayNode list = NODES.arrayNode();
        required.stream().sorted().forEach(list::add);
        schema.set("required", list);
    }

    private static boolean omittedWhenEmpty(RecordComponent component) {
        for (AnnotatedElement element : elements(component)) {
            JsonInclude include = element.getAnnotation(JsonInclude.class);
            if (include != null && include.value() != JsonInclude.Include.ALWAYS
                    && include.value() != JsonInclude.Include.USE_DEFAULTS) {
                return true;
            }
        }
        return false;
    }

    private static boolean nullable(RecordComponent component) {
        if (component.getAnnotatedType().isAnnotationPresent(Nullable.class)) {
            return true;
        }
        for (AnnotatedElement element : elements(component)) {
            if (element.isAnnotationPresent(Nullable.class)) {
                return true;
            }
        }
        return false;
    }

    private static List<AnnotatedElement> elements(RecordComponent component) {
        List<AnnotatedElement> elements = new ArrayList<>(List.of(component, component.getAccessor()));
        try {
            elements.add(component.getDeclaringRecord().getDeclaredField(component.getName()));
        } catch (NoSuchFieldException ignored) {
            // los componentes siempre tienen campo; por si acaso, basta con el componente y el accesor
        }
        return elements;
    }

    /** OpenAPI 3.1: {@code type: [X, "null"]}, o {@code anyOf: [$ref, {type: null}]} si es una referencia. */
    private static ObjectNode nullableOf(ObjectNode property) {
        JsonNode type = property.get("type");
        if (type != null && type.isString()) {
            ArrayNode types = NODES.arrayNode().add(type.asString()).add("null");
            property.set("type", types);
            return property;
        }
        if (type instanceof ArrayNode types) {
            boolean hasNull = false;
            for (JsonNode node : types) {
                hasNull |= "null".equals(node.asString());
            }
            if (!hasNull) {
                types.add("null");
            }
            return property;
        }
        ObjectNode wrapper = NODES.objectNode();
        ArrayNode anyOf = wrapper.putArray("anyOf");
        anyOf.add(property);
        anyOf.addObject().put("type", "null");
        return wrapper;
    }

    private static void rewriteRefs(JsonNode node, Map<String, String> renames) {
        if (node instanceof ObjectNode object) {
            for (String field : new ArrayList<>(object.propertyNames())) {
                JsonNode value = object.get(field);
                if ("$ref".equals(field) && value.isString() && value.asString().startsWith(REF)) {
                    String target = value.asString().substring(REF.length());
                    object.put(field, REF + renames.getOrDefault(target, target));
                } else {
                    rewriteRefs(value, renames);
                }
            }
        } else if (node instanceof ArrayNode array) {
            array.forEach(child -> rewriteRefs(child, renames));
        }
    }
}
