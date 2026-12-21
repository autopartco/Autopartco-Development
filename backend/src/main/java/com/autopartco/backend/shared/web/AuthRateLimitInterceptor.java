package com.autopartco.backend.shared.web;

import java.time.Duration;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Límite por IP y ruta en los flujos públicos de {@code /auth} que prueban credenciales o códigos, o envían correos:
 * login (contraseña, 2FA, social), verificación de correo y reenvíos, desbloqueo y recuperación de contraseña; además
 * {@code POST /account/settings/two-factor/disable} (contraseña). Por
 * defecto 10 por minuto ({@code app.auth-rate-limit.per-minute}); con Redis el límite es común a todas las
 * instancias. Las altas públicas que crean cuentas, suben archivos o envían correos (registro, solicitud de almacén,
 * aceptar invitación) tienen además un límite por hora ({@code app.signup-rate-limit.per-hour}, 5 por defecto). Exceso: 429 {@value #ERROR_CODE} (vía {@code GlobalExceptionHandler}). Complementa el bloqueo por
 * cuenta de {@code LoginAttemptService}.
 */
@Configuration(proxyBeanMethods = false)
public class AuthRateLimitInterceptor implements HandlerInterceptor, WebMvcConfigurer {
    static final String ERROR_CODE = "AUTH_RATE_LIMITED";
    static final String AUTH = ApiPaths.BASE + "/auth";
    /** Desactivar la 2FA con contraseña: prueba credenciales aunque esté fuera de {@code /auth}. */
    static final String TWO_FACTOR_DISABLE = ApiPaths.BASE + "/account/settings/two-factor/disable";
    /** Administración de la cuenta: prueban la contraseña o envían códigos aunque estén fuera de {@code /auth}. */
    static final String ME = ApiPaths.BASE + "/me";

    /** Ruta → grupo (clave del contador). Los dos pasos del login comparten grupo por método. */
    static final Map<String, String> POST_ROUTES = Map.ofEntries(
            Map.entry(AUTH + "/login", "login"),
            Map.entry(AUTH + "/login/two-factor", "login-2fa"),
            Map.entry(AUTH + "/login/two-factor/resend", "login-2fa-resend"),
            Map.entry(AUTH + "/verify-email/code", "verify"),
            Map.entry(AUTH + "/verify-email/resend", "verify-resend"),
            Map.entry(AUTH + "/unlock/request", "unlock"),
            Map.entry(AUTH + "/verify-email", "verify-link"),
            Map.entry(AUTH + "/unlock", "unlock-link"),
            Map.entry(ApiPaths.BASE + "/staff-invitations/preview", "staff-preview"),
            Map.entry(AUTH + "/password-recovery/request", "recovery"),
            Map.entry(AUTH + "/password-recovery/reset", "recovery-reset"),
            Map.entry(TWO_FACTOR_DISABLE, "2fa-disable"),
            Map.entry(ME + "/password", "password-change"),
            Map.entry(ME + "/email", "email-change"),
            Map.entry(ME + "/email/confirm", "email-confirm"),
            Map.entry(ME + "/deletion-request", "deletion"));
    /** Altas públicas: crean cuentas, suben documentos o envían correos. Límite por hora además del de minuto. */
    static final String STORE_APPLICATIONS = ApiPaths.BASE + "/store-applications";
    static final String STAFF_ACCEPT = ApiPaths.BASE + "/staff-invitations/accept";
    static final String STAFF_PREVIEW = ApiPaths.BASE + "/staff-invitations/preview";
    static final Map<String, String> SIGNUP_ROUTES = Map.of(
            AUTH + "/register", "register",
            STORE_APPLICATIONS, "store-application",
            STAFF_ACCEPT, "staff-accept");
    static final String UNLOCK_LINK = AUTH + "/unlock";
    static final String SOCIAL_PREFIX = AUTH + "/social/";
    static final String VERIFY_LINK = AUTH + "/verify-email";

    private final SlidingWindowRateLimiter limiter;
    private final SlidingWindowRateLimiter signupLimiter;

    public AuthRateLimitInterceptor(RateLimiters rateLimiters,
            @Value("${app.auth-rate-limit.per-minute:10}") int perMinute,
            @Value("${app.signup-rate-limit.per-hour:5}") int signupPerHour) {
        this.limiter = rateLimiters.create("auth", ERROR_CODE, perMinute, Duration.ofMinutes(1));
        this.signupLimiter = rateLimiters.create("signup", ERROR_CODE, signupPerHour, Duration.ofHours(1));
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this).addPathPatterns(AUTH + "/**", TWO_FACTOR_DISABLE, ME + "/password", ME + "/email",
                ME + "/email/confirm", ME + "/deletion-request", ME + "/identities/*/unlink", STORE_APPLICATIONS, STAFF_ACCEPT, STAFF_PREVIEW);
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        String group = group(request.getMethod(), request.getRequestURI().substring(request.getContextPath().length()));
        if (group != null) {
            String key = group + ":" + ClientIp.of(request);
            if (SIGNUP_ROUTES.containsValue(group)) {
                signupLimiter.acquire(key);
            }
            limiter.acquire(key);
        }
        return true;
    }

    static String group(String method, String path) {
        if ("POST".equals(method)) {
            String group = POST_ROUTES.get(path);
            if (group == null) {
                group = SIGNUP_ROUTES.get(path);
            }
            if (group != null) {
                return group;
            }
            if (path.startsWith(ME + "/identities/") && path.endsWith("/unlink")) {
                return "unlink";
            }
            return path.startsWith(SOCIAL_PREFIX) ? "social" : null;
        }
        if ("GET".equals(method) && STAFF_PREVIEW.equals(path)) {
            return "staff-preview";
        }
        if ("GET".equals(method) && VERIFY_LINK.equals(path)) {
            return "verify-link";
        }
        if ("GET".equals(method) && UNLOCK_LINK.equals(path)) {
            return "unlock-link";
        }
        return null;
    }
}
