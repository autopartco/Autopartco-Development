package com.autopartco.backend.core.search;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

import com.autopartco.backend.core.analytics.SearchText;
import com.autopartco.backend.core.organization.ServiceCategory;
import com.autopartco.backend.core.search.ParsedQuery.Correction;
import com.autopartco.backend.core.search.SearchDictionary.City;
import com.autopartco.backend.core.search.SearchDictionary.Make;
import com.autopartco.backend.core.search.SearchDictionary.Model;
import com.autopartco.backend.core.search.SearchDictionary.Vocabulary;

/**
 * Interpreta el texto libre del comprador (§1 del plan v2.0.0, «Interpretación de la consulta»):
 * <ol>
 *   <li>Normaliza: minúsculas, sin tildes, espacios simples, máximo {@value #MAX_LENGTH} caracteres.</li>
 *   <li>Referencia: la que sigue a un prefijo ({@code ref}, {@code cod}, {@code #}, «número de parte»…; 3 caracteres o
 *   más con algún dígito) o cualquier {@code [A-Z0-9-]{5,}} con dígito. Los prefijos nunca cuentan como palabra.</li>
 *   <li>Año: {@code 19xx|20xx} (de 1950 al año siguiente), rangos («2010-2015», «2010 a 2015») y años de dos dígitos
 *   («'08», o «08» y «08-13» justo después del vehículo).</li>
 *   <li>Ortografía de las palabras restantes: primero marca o modelo con un error (palabras de 5 letras o más,
 *   transposiciones incluidas), luego {@link SpellCorrector} sobre el léxico del catálogo.</li>
 *   <li>Vehículo sobre el texto ya corregido: nombre completo («mazda 3», con o sin la marca dentro del nombre del
 *   modelo), pegado o sin separadores («mazda3», «cx5», «sparkgt», «hilux2015»), marca y modelo; un modelo sin letras
 *   («3») solo con su marca. Municipios DIVIPOLA por nombre.</li>
 *   <li>Expande el texto restante con sinónimos y arma un {@code tsquery} con prefijo en la última palabra.</li>
 * </ol>
 * No consulta la BD: usa {@link SearchDictionary}.
 */
@Component
public class QueryParser {
    public static final int MAX_LENGTH = 120;
    static final int MAX_WORDS = 12;
    static final int MAX_NGRAM = 4;
    static final int FUZZY_MIN_LENGTH = 5;
    static final String BOGOTA_CODE = "11001";
    /**
     * Palabras vacías frecuentes en las búsquedas: no cuentan en el respaldo «cualquier palabra» ni llevan prefijo.
     * La configuración {@code spanish_unaccent} también las descarta del {@code tsquery}.
     */
    static final Set<String> STOPWORDS = Set.of("a", "al", "con", "de", "del", "el", "en", "la", "las", "lo", "los",
            "para", "por", "sin", "su", "un", "una", "y", "o", "e", "u", "que", "mi");
    /** Prefijos de una referencia («ref 12345», «número de parte 12345»): nunca son palabra del texto. */
    static final Set<String> REFERENCE_PREFIXES = Set.of("ref", "referencia", "cod", "codigo", "no", "nro", "num",
            "numero", "parte");
    /** Modelos numéricos escritos en letras tras su marca («mazda tres»). */
    static final Map<String, String> NUMBER_WORDS = Map.of("uno", "1", "dos", "2", "tres", "3", "cuatro", "4",
            "cinco", "5", "seis", "6", "siete", "7", "ocho", "8", "nueve", "9", "diez", "10");

    private static final Pattern GLUED_YEAR = Pattern.compile("([a-z][a-z0-9-]*?)-?((?:19|20)\\d{2})");
    private static final Pattern REFERENCE = Pattern.compile("[A-Z0-9-]{5,}");
    private static final Pattern PREFIXED_REFERENCE = Pattern.compile("[a-z0-9-]{3,}");
    private static final Pattern HAS_DIGIT = Pattern.compile(".*\\d.*");
    static final Pattern LETTERS = Pattern.compile("[a-z]+");
    private static final Pattern NON_ALNUM = Pattern.compile("[^a-z0-9]+");

    private final SearchDictionary dictionary;
    private volatile QueryIndex index;

    public QueryParser(SearchDictionary dictionary) {
        this.dictionary = dictionary;
    }

    /** Minúsculas, sin tildes, solo {@code [a-z0-9]} separados por un espacio; {@code null} si queda vacío. */
    public static String normalizeName(String value) {
        String normalized = SearchText.normalize(value);
        if (normalized == null) {
            return null;
        }
        String clean = NON_ALNUM.matcher(normalized).replaceAll(" ").strip();
        return clean.isEmpty() ? null : clean;
    }

    /** {@code interpret=false}: no reconoce ni corrige nada; todo el texto se busca como texto (con sinónimos). */
    public ParsedQuery parse(String raw, boolean interpret) {
        String normalized = SearchText.normalize(raw);
        if (normalized == null) {
            return ParsedQuery.EMPTY;
        }
        if (normalized.length() > MAX_LENGTH) {
            normalized = normalized.substring(0, MAX_LENGTH).strip();
        }
        QueryIndex lookup = index();
        QueryTokens tokens = QueryTokens.of(normalized);
        Integer yearFrom = null;
        Integer yearTo = null;
        String reference = null;
        Make make = null;
        Model model = null;
        City city = null;
        List<Correction> corrections = new ArrayList<>();
        if (interpret) {
            splitGluedYears(tokens, lookup);
            reference = findPrefixedReference(tokens);
            int[] years = QueryYears.find(tokens);
            if (reference == null) {
                reference = findReference(tokens, lookup);
            }
            correctSpelling(tokens, lookup, corrections);

            int vehicleEnd = -1;
            Match<Model> combo = longest(tokens, 1, MAX_NGRAM, key -> single(lookup.modelsByFullName.get(key)));
            if (combo == null) {
                combo = longest(tokens, 1, 3, key -> single(lookup.compactModels.get(compact(key))));
            }
            if (combo != null) {
                model = combo.value();
                make = lookup.makesById.get(model.makeId());
                vehicleEnd = combo.end();
            }
            if (make == null) {
                Match<Make> exactMake = longest(tokens, 1, 3, lookup.makesByName::get);
                if (exactMake != null) {
                    make = exactMake.value();
                    vehicleEnd = exactMake.end();
                }
            }
            if (model == null) {
                UUID makeId = make == null ? null : make.id();
                Match<Model> exactModel = longest(tokens, 1, 3,
                        key -> pickModel(lookup.modelsByName.get(key), makeId));
                if (exactModel == null && makeId != null) {
                    exactModel = longest(tokens, 1, 3,
                            key -> pickModel(lookup.compactModels.get(compact(key)), makeId));
                }
                if (exactModel != null) {
                    model = exactModel.value();
                    make = lookup.makesById.get(model.makeId());
                    vehicleEnd = Math.max(vehicleEnd, exactModel.end());
                }
            }
            if (years == null && vehicleEnd >= 0) {
                years = QueryYears.findAfter(tokens, vehicleEnd + 1);
            }
            if (years != null) {
                yearFrom = years[0];
                yearTo = years[1];
            }
            Match<City> exactCity = longest(tokens, 1, 3,
                    key -> key.length() >= 4 ? lookup.citiesByName.get(key) : null);
            city = exactCity == null ? null : exactCity.value();
        }
        List<String> words = new ArrayList<>();
        for (int i = 0; i < tokens.size() && words.size() < MAX_WORDS; i++) {
            if (tokens.used[i]) {
                continue;
            }
            for (String word : NON_ALNUM.matcher(tokens.get(i)).replaceAll(" ").strip().split(" ")) {
                if (!word.isEmpty() && words.size() < MAX_WORDS) {
                    words.add(word);
                }
            }
        }
        List<String> groups = groups(words, lookup.synonyms);
        List<String> anyTerms = new ArrayList<>();
        for (int i = 0; i < words.size(); i++) {
            if (!STOPWORDS.contains(words.get(i))) {
                anyTerms.add(groups.get(i));
            }
        }
        String modelTerm = model == null ? null : modelTerm(model, make);
        String vehicleTsQuery = make == null ? null
                : modelTerm == null ? phrase(make.name()) : phrase(make.name()) + " | " + modelTerm;
        // Intención de servicio sobre el texto completo (los términos de servicio no se descuentan del texto buscado).
        ServiceCategory serviceCategory = interpret ? ServiceTerms.intent(normalizeName(normalized)) : null;
        Integer year = yearFrom == null ? null : yearFrom + (yearTo - yearFrom) / 2;
        return new ParsedQuery(normalized, words, groups.isEmpty() ? null : String.join(" & ", groups), reference,
                make, model, year, city, anyTerms, vehicleTsQuery, modelTerm, serviceCategory, yearFrom, yearTo,
                corrections);
    }

    /** Nombre normalizado como término de {@code tsquery}: {@code palabra} o {@code (varias & palabras)}. */
    static String phrase(String name) {
        String normalized = normalizeName(name);
        if (normalized == null) {
            return null;
        }
        String[] parts = normalized.split(" ");
        return parts.length == 1 ? parts[0] : "(" + String.join(" & ", parts) + ")";
    }

    /** El modelo en el texto: su nombre si tiene letras; si no («3»), junto a la marca («mazda & 3»). */
    private static String modelTerm(Model model, Make make) {
        String name = normalizeName(model.name());
        if (name == null) {
            return null;
        }
        if (name.chars().anyMatch(Character::isLetter) || make == null) {
            return phrase(name);
        }
        return phrase(make.name() + " " + name);
    }

    /**
     * {@code (palabra | sinónimo | (frase & de & sinónimo)) & … & última:*}. Solo {@code [a-z0-9]} y operadores: no
     * admite sintaxis del usuario.
     */
    static String tsQuery(List<String> words, Map<String, List<String>> synonyms) {
        List<String> groups = groups(words, synonyms);
        return groups.isEmpty() ? null : String.join(" & ", groups);
    }

    /** Un grupo por palabra: la palabra (con prefijo si es la última) o la alternativa con sus sinónimos. */
    private static List<String> groups(List<String> words, Map<String, List<String>> synonyms) {
        List<String> groups = new ArrayList<>();
        for (int i = 0; i < words.size(); i++) {
            String word = words.get(i);
            boolean last = i == words.size() - 1;
            List<String> alternatives = new ArrayList<>();
            // Sin prefijo en palabras vacías: «para:*» encontraría «parabrisas».
            alternatives.add(last && word.length() >= 3 && !STOPWORDS.contains(word) ? word + ":*" : word);
            for (String expansion : synonymsOf(word, synonyms)) {
                String[] parts = expansion.split(" ");
                alternatives.add(parts.length == 1 ? parts[0] : "(" + String.join(" & ", parts) + ")");
            }
            groups.add(alternatives.size() == 1 ? alternatives.getFirst() : "(" + String.join(" | ", alternatives) + ")");
        }
        return groups;
    }

    /** Sinónimos de la palabra o, si no tiene, de su singular («plumillas» → «plumilla», «faroles» → «farol»). */
    static List<String> synonymsOf(String word, Map<String, List<String>> synonyms) {
        List<String> exact = synonyms.get(word);
        if (exact != null) {
            return exact;
        }
        if (word.length() > 3 && word.endsWith("s")) {
            List<String> singular = synonyms.get(word.substring(0, word.length() - 1));
            if (singular != null) {
                return singular;
            }
            if (word.length() > 4 && word.endsWith("es")) {
                return synonyms.getOrDefault(word.substring(0, word.length() - 2), List.of());
            }
        }
        return List.of();
    }

    // ------------------------------------------------------------------ tokens

    /** «hilux2015», «mazda3-2015»: separa el año pegado a un vehículo conocido. */
    private static void splitGluedYears(QueryTokens tokens, QueryIndex lookup) {
        for (int i = 0; i < tokens.size(); i++) {
            Matcher glued = GLUED_YEAR.matcher(tokens.get(i));
            if (glued.matches()) {
                String head = normalizeName(glued.group(1));
                if (head != null && lookup.isVehicle(head)) {
                    tokens.split(i, glued.group(1), glued.group(2));
                    i++;
                }
            }
        }
    }

    // ------------------------------------------------------------------ referencia y año

    /**
     * La referencia que sigue a un prefijo («ref a49457», «cod 1234», «#1234», «número de parte 89643»). Marca como
     * usados todos los prefijos, haya o no referencia: no son palabras del producto.
     */
    private static String findPrefixedReference(QueryTokens tokens) {
        String reference = null;
        boolean prefixed = false;
        for (int i = 0; i < tokens.size(); i++) {
            String token = tokens.get(i);
            if (REFERENCE_PREFIXES.contains(token)) {
                tokens.used[i] = true;
                prefixed = true;
                continue;
            }
            if (prefixed && token.equals("de") && i + 1 < tokens.size()
                    && REFERENCE_PREFIXES.contains(tokens.get(i + 1))) {
                tokens.used[i] = true;
                continue;
            }
            if (reference == null && (prefixed || tokens.hashed.get(i))
                    && PREFIXED_REFERENCE.matcher(token).matches() && HAS_DIGIT.matcher(token).matches()) {
                tokens.used[i] = true;
                reference = token.toUpperCase(Locale.ROOT);
            }
            prefixed = false;
        }
        return reference;
    }

    private static String findReference(QueryTokens tokens, QueryIndex lookup) {
        for (int i = 0; i < tokens.size(); i++) {
            String token = tokens.get(i);
            String candidate = token.toUpperCase(Locale.ROOT);
            if (!tokens.used[i] && REFERENCE.matcher(candidate).matches() && HAS_DIGIT.matcher(candidate).matches()
                    && QueryYears.shortYears(token) == null && !lookup.isVehicle(normalizeName(token))) {
                tokens.used[i] = true;
                return candidate;
            }
        }
        return null;
    }

    // ------------------------------------------------------------------ ortografía

    /**
     * Corrige en su sitio los tokens libres de letras: primero como marca o modelo con un error (la lógica difusa de
     * vehículos), luego con el léxico del catálogo. Un vehículo mal escrito nunca se convierte en otra palabra: si se
     * parece a una marca o modelo, se queda con ese nombre. Las palabras de vehículos, municipios y vacías no se tocan;
     * las de menos de 5 letras no se corrigen hacia un vehículo.
     */
    private static void correctSpelling(QueryTokens tokens, QueryIndex lookup, List<Correction> corrections) {
        for (int i = 0; i < tokens.size(); i++) {
            String token = tokens.get(i);
            if (tokens.used[i] || !LETTERS.matcher(token).matches()) {
                continue;
            }
            String number = NUMBER_WORDS.get(token);
            if (number != null) {
                if (i > 0 && lookup.makesByName.containsKey(tokens.get(i - 1))
                        && lookup.modelsByFullName.containsKey(tokens.get(i - 1) + " " + number)) {
                    replace(tokens, i, number, corrections);
                }
                continue;
            }
            if (STOPWORDS.contains(token) || lookup.vehicleWords.contains(token) || lookup.isVehicle(token)
                    || lookup.cityWords.contains(token)) {
                continue;
            }
            String fixed = token.length() >= FUZZY_MIN_LENGTH && !lookup.domainWords.contains(token)
                    ? lookup.vehicleSpelling(token) : null;
            if (fixed == null) {
                fixed = lookup.speller.correct(token)
                        .filter(word -> token.length() >= FUZZY_MIN_LENGTH || !lookup.vehicleWords.contains(word))
                        .orElse(null);
            }
            if (fixed != null) {
                replace(tokens, i, fixed, corrections);
            }
        }
    }

    private static void replace(QueryTokens tokens, int i, String to, List<Correction> corrections) {
        corrections.add(new Correction(tokens.get(i), to));
        tokens.values.set(i, to);
        tokens.raws.set(i, to);
    }

    // ------------------------------------------------------------------ vehículo

    private record Match<T>(T value, int start, int end) {
    }

    /** El n-grama más largo (de {@code max} a {@code min} tokens contiguos libres) que {@code lookup} reconoce. */
    private static <T> Match<T> longest(QueryTokens tokens, int min, int max, Function<String, T> lookup) {
        for (int n = max; n >= min; n--) {
            for (int start = 0; start + n <= tokens.size(); start++) {
                boolean free = true;
                for (int k = start; k < start + n; k++) {
                    free &= !tokens.used[k];
                }
                if (!free) {
                    continue;
                }
                String key = normalizeName(String.join(" ", tokens.values.subList(start, start + n)));
                T value = key == null ? null : lookup.apply(key);
                if (value != null) {
                    for (int k = start; k < start + n; k++) {
                        tokens.used[k] = true;
                    }
                    return new Match<>(value, start, start + n - 1);
                }
            }
        }
        return null;
    }

    /** Clave sin separadores («cx 5» → «cx5»); {@code null} si junta palabras vacías («de l200»). */
    private static String compact(String key) {
        String[] parts = key.split(" ");
        if (parts.length > 1) {
            for (String part : parts) {
                if (STOPWORDS.contains(part)) {
                    return null;
                }
            }
        }
        return String.join("", parts);
    }

    private static <T> T single(List<T> candidates) {
        return candidates != null && candidates.size() == 1 ? candidates.getFirst() : null;
    }

    /** Un único candidato o, si hay marca reconocida, el único de esa marca. */
    private static Model pickModel(List<Model> candidates, UUID makeId) {
        if (candidates == null || candidates.isEmpty()) {
            return null;
        }
        List<Model> filtered = makeId == null ? candidates
                : candidates.stream().filter(model -> makeId.equals(model.makeId())).toList();
        return filtered.size() == 1 ? filtered.getFirst() : null;
    }

    /** Distancia de edición con transposición de letras vecinas (Damerau restringida). */
    static int distance(String a, String b) {
        int[][] d = new int[a.length() + 1][b.length() + 1];
        for (int i = 0; i <= a.length(); i++) {
            d[i][0] = i;
        }
        for (int j = 0; j <= b.length(); j++) {
            d[0][j] = j;
        }
        for (int i = 1; i <= a.length(); i++) {
            for (int j = 1; j <= b.length(); j++) {
                int cost = a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1;
                d[i][j] = Math.min(Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1), d[i - 1][j - 1] + cost);
                if (i > 1 && j > 1 && a.charAt(i - 1) == b.charAt(j - 2) && a.charAt(i - 2) == b.charAt(j - 1)) {
                    d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
                }
            }
        }
        return d[a.length()][b.length()];
    }

    private QueryIndex index() {
        Vocabulary vocabulary = dictionary.vocabulary();
        Vocabulary source = vocabulary == null ? Vocabulary.EMPTY : vocabulary;
        QueryIndex current = index;
        if (current != null && current.source == source) {
            return current;
        }
        synchronized (this) {
            current = index;
            if (current != null && current.source == source) {
                return current;
            }
            QueryIndex built = new QueryIndex(source);
            index = built;
            return built;
        }
    }
}
