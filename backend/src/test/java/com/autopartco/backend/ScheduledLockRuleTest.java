package com.autopartco.backend;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.methods;
import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.annotation.Schedules;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.lang.EvaluationResult;

import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;

/**
 * Todo {@code @Scheduled} lleva {@code @SchedulerLock}: durante un despliegue blue/green corren dos instancias y sin
 * candado la tarea se ejecutaría dos veces (fundación T3).
 */
class ScheduledLockRuleTest {
    static final ArchRule SCHEDULED_TASKS_ARE_LOCKED = methods()
            .that().areAnnotatedWith(Scheduled.class).or().areAnnotatedWith(Schedules.class)
            .should().beAnnotatedWith(SchedulerLock.class)
            .because("con blue/green corren dos instancias a la vez");

    @Test
    void everyScheduledTaskHasASchedulerLock() {
        JavaClasses production = new ClassFileImporter()
                .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
                .importPackages("com.autopartco.backend");

        assertThat(production.stream().anyMatch(c -> c.getMethods().stream()
                .anyMatch(m -> m.isAnnotatedWith(Scheduled.class)))).isTrue();
        SCHEDULED_TASKS_ARE_LOCKED.check(production);
    }

    @Test
    void aScheduledTaskWithoutLockBreaksTheRule() {
        EvaluationResult result = SCHEDULED_TASKS_ARE_LOCKED.evaluate(new ClassFileImporter().importClasses(Unlocked.class));

        assertThat(result.hasViolation()).isTrue();
        assertThat(result.getFailureReport().getDetails()).anyMatch(line -> line.contains("Unlocked.run()"));
    }

    static class Unlocked {
        @Scheduled(fixedDelay = 1_000)
        void run() {
        }
    }
}
