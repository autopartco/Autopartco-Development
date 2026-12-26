package com.autopartco.backend.core.search;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import com.autopartco.backend.core.search.SearchDictionary.City;
import com.autopartco.backend.core.search.SearchDictionary.Make;
import com.autopartco.backend.core.search.SearchDictionary.Model;
import com.autopartco.backend.core.search.SearchDictionary.Vocabulary;

/** Búsquedas derivadas del vocabulario de {@link QueryParser}; se reconstruye cuando cambia la instancia del vocabulario. */
final class QueryIndex {
    final Vocabulary source;
    final Map<UUID, Make> makesById = new HashMap<>();
    final Map<String, Make> makesByName = new HashMap<>();
    /** Modelo por nombre sin la marca, solo si tiene letras («cx 5», «spark gt», «kicks»). */
    final Map<String, List<Model>> modelsByName = new HashMap<>();
    /** Modelo por «marca + nombre sin la marca» («mazda 3», tanto de «3» como de «Mazda 3»). */
    final Map<String, List<Model>> modelsByFullName = new HashMap<>();
    /** Las dos claves anteriores sin separadores («mazda3», «cx5», «sparkgt»). */
    final Map<String, List<Model>> compactModels = new HashMap<>();
    final Map<String, Make> fuzzyMakes = new HashMap<>();
    final Map<String, List<Model>> fuzzyModels = new HashMap<>();
    final Map<String, City> citiesByName = new HashMap<>();
    final Map<String, List<String>> synonyms;
    final Set<String> domainWords = new HashSet<>();
    /** Palabras de los nombres de marcas y modelos. */
    final Set<String> vehicleWords = new HashSet<>();
    final Set<String> cityWords = new HashSet<>();
    final SpellCorrector speller;

    QueryIndex(Vocabulary vocabulary) {
        source = vocabulary;
        synonyms = vocabulary.synonyms();
        for (Make make : vocabulary.makes()) {
            String name = QueryParser.normalizeName(make.name());
            if (name == null) {
                continue;
            }
            makesById.put(make.id(), make);
            makesByName.putIfAbsent(name, make);
            vehicleWords.addAll(List.of(name.split(" ")));
            if (!name.contains(" ") && name.length() >= 4) {
                fuzzyMakes.putIfAbsent(name, make);
            }
        }
        for (Model model : vocabulary.models()) {
            String name = QueryParser.normalizeName(model.name());
            Make make = makesById.get(model.makeId());
            if (name == null || make == null) {
                continue;
            }
            String makeName = QueryParser.normalizeName(make.name());
            // En el catálogo el modelo puede incluir la marca («Mazda 3») o no («3»): las dos formas valen igual.
            String bare = name.startsWith(makeName + " ") ? name.substring(makeName.length() + 1) : name;
            String full = makeName + " " + bare;
            addModel(modelsByFullName, full, model);
            addModel(compactModels, full.replace(" ", ""), model);
            vehicleWords.addAll(List.of(name.split(" ")));
            // Un modelo solo (sin la marca) debe tener letras: «3» o «626» solo se reconocen como «mazda 3».
            if (bare.length() >= 2 && bare.chars().anyMatch(Character::isLetter)) {
                addModel(modelsByName, bare, model);
                if (bare.replace(" ", "").length() >= 3) {
                    addModel(compactModels, bare.replace(" ", ""), model);
                }
                if (!bare.contains(" ") && bare.length() >= 4 && QueryParser.LETTERS.matcher(bare).matches()) {
                    addModel(fuzzyModels, bare, model);
                }
            }
        }
        Comparator<City> preference = Comparator.comparing(City::capital).thenComparingLong(City::population);
        for (City city : vocabulary.cities()) {
            for (String alias : cityAliases(city.name())) {
                citiesByName.merge(alias, city,
                        (current, candidate) -> preference.compare(candidate, current) > 0 ? candidate : current);
            }
        }
        City bogota = vocabulary.cities().stream()
                .filter(city -> QueryParser.BOGOTA_CODE.equals(city.code()))
                .findFirst()
                .orElse(new City(QueryParser.BOGOTA_CODE, "Bogotá, D.C.", true, 0));
        citiesByName.put("bogota", bogota);
        citiesByName.put("bogota dc", bogota);
        citiesByName.keySet().forEach(alias -> cityWords.addAll(List.of(alias.split(" "))));
        synonyms.forEach((term, expansions) -> {
            domainWords.addAll(List.of(term.split(" ")));
            expansions.forEach(expansion -> domainWords.addAll(List.of(expansion.split(" "))));
        });
        speller = new SpellCorrector(lexicon(vocabulary));
    }

    /**
     * Léxico del corrector: el del catálogo, más las palabras de marcas, modelos y sinónimos como destinos; las
     * palabras vacías, prefijos de referencia, años, números, municipios y servicios solo como conocidas.
     */
    private Map<String, Integer> lexicon(Vocabulary vocabulary) {
        Map<String, Integer> lexicon = new HashMap<>();
        vocabulary.lexicon().forEach((word, frequency) -> {
            if (word != null && QueryParser.LETTERS.matcher(word).matches()) {
                lexicon.merge(word, frequency == null ? 0 : frequency, Integer::sum);
            }
        });
        Set<String> targets = new HashSet<>(vehicleWords);
        targets.addAll(domainWords);
        for (String word : targets) {
            if (word.length() >= 3 && QueryParser.LETTERS.matcher(word).matches()) {
                lexicon.merge(word, 1, Math::max);
            }
        }
        Set<String> known = new HashSet<>(QueryParser.STOPWORDS);
        known.addAll(QueryParser.REFERENCE_PREFIXES);
        known.addAll(QueryYears.YEAR_WORDS);
        known.addAll(QueryYears.RANGE_WORDS);
        known.addAll(QueryParser.NUMBER_WORDS.keySet());
        known.addAll(cityWords);
        ServiceTerms.all().forEach(entry -> entry.terms()
                .forEach(term -> known.addAll(List.of(term.split(" ")))));
        for (String word : known) {
            if (QueryParser.LETTERS.matcher(word).matches()) {
                lexicon.putIfAbsent(word, 0);
            }
        }
        return lexicon;
    }

    private static void addModel(Map<String, List<Model>> map, String key, Model model) {
        List<Model> models = map.computeIfAbsent(key, ignored -> new ArrayList<>());
        if (!models.contains(model)) {
            models.add(model);
        }
    }

    /** Nombre normalizado de marca o modelo (con o sin la marca, con o sin separadores). */
    boolean isVehicle(String name) {
        return makesByName.containsKey(name) || modelsByName.containsKey(name)
                || modelsByFullName.containsKey(name) || compactModels.containsKey(name.replace(" ", ""));
    }

    /**
     * La marca o el modelo (una palabra) a un error de {@code token}, si es uno solo. No corrige una palabra del
     * catálogo más frecuente que ese nombre: sería una palabra real, no una marca mal escrita.
     */
    String vehicleSpelling(String token) {
        String found = null;
        for (String name : fuzzyMakes.keySet()) {
            if (Math.abs(name.length() - token.length()) <= 1 && QueryParser.distance(token, name) <= 1) {
                if (found != null && !found.equals(name)) {
                    return null;
                }
                found = name;
            }
        }
        if (found == null) {
            for (String name : fuzzyModels.keySet()) {
                if (Math.abs(name.length() - token.length()) <= 1 && QueryParser.distance(token, name) <= 1) {
                    if (found != null && !found.equals(name)) {
                        return null;
                    }
                    found = name;
                }
            }
        }
        if (found != null && speller.frequency(token) > speller.frequency(found)) {
            return null;
        }
        return found;
    }

    /** Nombre completo y la parte antes de «,» o «(» («Bogotá, D.C.» → «bogota d c» y «bogota»). */
    private static List<String> cityAliases(String name) {
        List<String> aliases = new ArrayList<>();
        String full = QueryParser.normalizeName(name);
        if (full != null) {
            aliases.add(full);
        }
        if (name != null) {
            String head = QueryParser.normalizeName(name.split("[,(]", 2)[0]);
            if (head != null && !head.equals(full)) {
                aliases.add(head);
            }
        }
        return aliases;
    }
}
