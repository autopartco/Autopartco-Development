package com.autopartco.backend.core.payments.internal;

import javax.sql.DataSource;

import net.javacrumbs.shedlock.core.LockProvider;
import net.javacrumbs.shedlock.provider.jdbctemplate.JdbcTemplateLockProvider;
import net.javacrumbs.shedlock.spring.annotation.EnableSchedulerLock;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;

import com.autopartco.backend.core.payments.WompiProperties;

/**
 * Registra las propiedades de Wompi ({@code wompi.*}) y es la única activación de {@code @Scheduled} del backend
 * (plan Wompi, N11): la usan la conciliación y el vencimiento del marketplace y la conciliación de suscripciones,
 * que dependen de este módulo.
 */
@Configuration
@EnableScheduling
@EnableSchedulerLock(defaultLockAtMostFor = "PT10M")
@EnableConfigurationProperties(WompiProperties.class)
public class PaymentsConfig {
    static final int SCHEDULER_POOL_SIZE = 2;

    /**
     * Único {@code TaskScheduler}: dos hilos para que un trabajo lento (p. ej. Wompi sin responder) no frene al otro.
     * Se llama {@code taskScheduler} para que {@code @Scheduled} lo use.
     */
    @Bean(name = "taskScheduler")
    ThreadPoolTaskScheduler taskScheduler() {
        ThreadPoolTaskScheduler scheduler = new ThreadPoolTaskScheduler();
        scheduler.setPoolSize(SCHEDULER_POOL_SIZE);
        scheduler.setThreadNamePrefix("payments-jobs-");
        scheduler.setWaitForTasksToCompleteOnShutdown(false);
        return scheduler;
    }

    /** Bloqueo distribuido de los {@code @Scheduled} (tabla {@code shedlock}, reloj de la BD) para blue/green. */
    @Bean
    LockProvider lockProvider(DataSource dataSource) {
        return new JdbcTemplateLockProvider(JdbcTemplateLockProvider.Configuration.builder()
                .withJdbcTemplate(new JdbcTemplate(dataSource))
                .withTableName("shedlock")
                .usingDbTime()
                .build());
    }
}
