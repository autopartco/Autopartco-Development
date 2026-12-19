package com.autopartco.backend.shared.config;

import java.util.concurrent.Executor;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.AsyncConfigurer;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

import lombok.extern.slf4j.Slf4j;

/**
 * Único pool para el trabajo asíncrono tras el commit (B5 del plan de saneamiento): avisos y correos. Sustituye a los
 * cinco pools que tenía cada módulo.
 * <ul>
 *   <li>Es el ejecutor por defecto de {@code @Async}, así que lo usan los {@code @ApplicationModuleListener}: avisos de
 *   negocio guardados en {@code event_publication} (ver {@link EventPublicationJobs}).</li>
 *   <li>Los correos con datos secretos (códigos 2FA, enlaces de verificación, avisos de seguridad) usan su propio pool,
 *   {@link #SECURITY_MAIL_EXECUTOR}, y siguen en memoria: no se guardan en la base de datos. Va aparte para que una
 *   tanda de reenvíos de avisos de negocio nunca retrase ni descarte un código 2FA.</li>
 * </ul>
 * Con la cola llena la tarea se descarta con un aviso en el log, sin tumbar la petición ya confirmada. Un aviso de
 * negocio descartado no se pierde: su publicación queda pendiente y la reenvía {@link EventPublicationJobs}.
 */
@Configuration(proxyBeanMethods = false)
@EnableAsync
@Slf4j
public class AsyncConfig implements AsyncConfigurer {
    public static final String NOTIFICATION_EXECUTOR = "notificationExecutor";
    public static final String SECURITY_MAIL_EXECUTOR = "securityMailExecutor";

    private final ThreadPoolTaskExecutor executor = pool("notify-", 3, 500);

    @Bean(NOTIFICATION_EXECUTOR)
    ThreadPoolTaskExecutor notificationExecutor() {
        return executor;
    }

    @Override
    public Executor getAsyncExecutor() {
        return executor;
    }

    @Bean(SECURITY_MAIL_EXECUTOR)
    ThreadPoolTaskExecutor securityMailExecutor() {
        // El usuario puede pedir el reenvío del código: descartar es aceptable, retrasar no.
        return pool("security-mail-", 2, 200);
    }

    /**
     * Hilos acotados: los avisos de negocio corren en una transacción (se revierte el aviso in-app si falla el correo),
     * así que cada hilo puede tener una conexión de Hikari mientras espera al SMTP. 3 + 2 deja sitio a las peticiones web.
     */
    private static ThreadPoolTaskExecutor pool(String prefix, int maxThreads, int queue) {
        ThreadPoolTaskExecutor pool = new ThreadPoolTaskExecutor();
        pool.setCorePoolSize(1);
        pool.setMaxPoolSize(maxThreads);
        pool.setQueueCapacity(queue);
        pool.setThreadNamePrefix(prefix);
        // Al apagar (despliegue) espera a que terminen los envíos en curso; lo pendiente lo reenvía el registro.
        pool.setWaitForTasksToCompleteOnShutdown(true);
        pool.setAwaitTerminationSeconds(20);
        pool.setRejectedExecutionHandler((task, threadPool) -> log.warn("{} queue full: task discarded", prefix));
        return pool;
    }
}
