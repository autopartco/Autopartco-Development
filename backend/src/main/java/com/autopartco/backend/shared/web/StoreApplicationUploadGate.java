package com.autopartco.backend.shared.web;

import java.io.IOException;
import java.util.concurrent.Semaphore;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import com.autopartco.backend.shared.error.ApiError;
import com.autopartco.backend.shared.error.ErrorResponse;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import tools.jackson.databind.ObjectMapper;

/**
 * Tope de solicitudes de almacén ({@code POST /store-applications}) procesándose a la vez (S1 del plan de saneamiento).
 * Es un alta pública que sube hasta 4 documentos de 10 MB y los lee en memoria para enviarlos a Storage: unas pocas en
 * paralelo bastan para agotar la memoria del VPS. El límite por IP de {@link AuthRateLimitInterceptor} no lo evita
 * (varias IP a la vez) y llega tarde: el interceptor corre después de que el {@code DispatcherServlet} lea el
 * multipart. Este filtro corre antes de leer el cuerpo y, sin cupo, responde 429 {@value #ERROR_CODE} con
 * {@code Retry-After}. El contador es local: hay una sola instancia del backend.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class StoreApplicationUploadGate extends OncePerRequestFilter {
    static final String ERROR_CODE = "UPLOADS_BUSY";
    static final String RETRY_AFTER_SECONDS = "30";

    private final Semaphore permits;
    private final ObjectMapper objectMapper;

    public StoreApplicationUploadGate(ObjectMapper objectMapper,
            @Value("${app.store-application.max-concurrent-uploads:2}") int maxConcurrent) {
        if (maxConcurrent < 1) {
            throw new IllegalArgumentException("app.store-application.max-concurrent-uploads debe ser al menos 1");
        }
        this.permits = new Semaphore(maxConcurrent);
        this.objectMapper = objectMapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getRequestURI().substring(request.getContextPath().length());
        return !("POST".equals(request.getMethod()) && AuthRateLimitInterceptor.STORE_APPLICATIONS.equals(path));
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        if (!permits.tryAcquire()) {
            reject(response);
            return;
        }
        try {
            chain.doFilter(request, response);
        } finally {
            permits.release();
        }
    }

    private void reject(HttpServletResponse response) throws IOException {
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setHeader("Retry-After", RETRY_AFTER_SECONDS);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        objectMapper.writeValue(response.getOutputStream(), new ErrorResponse(new ApiError(ERROR_CODE,
                "Estamos recibiendo muchas solicitudes en este momento. Inténtalo de nuevo en un minuto.", null)));
    }
}
