package com.autopartco.backend;

import static com.tngtech.archunit.core.domain.JavaClass.Predicates.assignableTo;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noFields;

import java.util.concurrent.Executor;

import org.junit.jupiter.api.Test;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;

/** B14: ningún pool de hilos estático; los ejecutores son beans (o del componente que los cierra en su ciclo de vida). */
class StaticExecutorRuleTest {
    @Test
    void noStaticExecutorFields() {
        JavaClasses classes = new ClassFileImporter()
                .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
                .importPackages("com.autopartco.backend");

        noFields().that().areStatic().should().haveRawType(assignableTo(Executor.class))
                .because("un pool estático nunca se cierra ni se configura; usa un bean de AsyncConfig")
                .allowEmptyShould(true)
                .check(classes);
    }
}
