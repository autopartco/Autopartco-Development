package com.autopartco.backend.core.payments.internal;

import static org.assertj.core.api.Assertions.assertThat;

import java.lang.reflect.Method;
import java.security.CodeSource;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.AnnotatedBeanDefinition;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.type.filter.RegexPatternTypeFilter;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.annotation.Schedules;
import org.springframework.util.ClassUtils;

import net.javacrumbs.shedlock.spring.annotation.SchedulerLock;

/** Todo {@code @Scheduled} del backend debe llevar {@code @SchedulerLock} con nombre único (despliegue blue/green). */
class SchedulerLockCoverageTest {

    @Test
    void everyScheduledMethodHasUniqueSchedulerLock() throws Exception {
        ClassPathScanningCandidateComponentProvider scanner = new ClassPathScanningCandidateComponentProvider(false) {
            @Override
            protected boolean isCandidateComponent(AnnotatedBeanDefinition beanDefinition) {
                return true;
            }
        };
        scanner.addIncludeFilter(new RegexPatternTypeFilter(Pattern.compile(".*")));

        List<String> missing = new ArrayList<>();
        Set<String> names = new HashSet<>();
        List<String> duplicates = new ArrayList<>();
        int scheduled = 0;

        for (BeanDefinition definition : scanner.findCandidateComponents("com.autopartco.backend")) {
            Class<?> type = ClassUtils.forName(definition.getBeanClassName(), getClass().getClassLoader());
            if (isTestClass(type)) {
                // Fixtures de prueba (p. ej. ScheduledLockRuleTest.Unlocked) violan la regla a propósito.
                continue;
            }
            for (Method method : type.getDeclaredMethods()) {
                if (!method.isAnnotationPresent(Scheduled.class) && !method.isAnnotationPresent(Schedules.class)) {
                    continue;
                }
                scheduled++;
                String id = type.getSimpleName() + "." + method.getName();
                SchedulerLock lock = method.getAnnotation(SchedulerLock.class);
                if (lock == null) {
                    missing.add(id);
                } else if (lock.name().isBlank() || lock.name().length() > 64) {
                    missing.add(id + " (nombre inválido)");
                } else if (!names.add(lock.name())) {
                    duplicates.add(lock.name());
                }
            }
        }

        assertThat(scheduled).as("métodos @Scheduled encontrados").isGreaterThan(0);
        assertThat(missing).as("@Scheduled sin @SchedulerLock").isEmpty();
        assertThat(duplicates).as("nombres de lock repetidos").isEmpty();
    }

    private static boolean isTestClass(Class<?> type) {
        CodeSource source = type.getProtectionDomain().getCodeSource();
        return source != null && source.getLocation().toString().contains("/test-classes/");
    }
}
