package com.autopartco.backend.operations.metrics;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import com.autopartco.backend.shared.error.BadRequestException;
import com.autopartco.backend.shared.error.TooManyRequestsException;

class WebVitalsControllerTest {
    private static final String BODY = """
            {"route":"/producto/:id","device":"mobile","metrics":{"LCP":1200,"INP":80,"CLS":0,"TTFB":300}}""";

    private final WebVitalsRecorder recorder = mock(WebVitalsRecorder.class);
    private final WebVitalsController controller = new WebVitalsController(recorder, Clock.systemUTC());

    private static MockHttpServletRequest request(String ip, String body) {
        MockHttpServletRequest http = new MockHttpServletRequest("POST", WebVitalsController.PATH);
        http.setRemoteAddr(ip);
        http.setContentType("text/plain");
        http.setContent(body.getBytes(StandardCharsets.UTF_8));
        return http;
    }

    @Test
    void recordsATemplateRouteAndLimitsPerIp() throws Exception {
        for (int i = 0; i < WebVitalsController.PER_MINUTE; i++) {
            controller.collect(request("203.0.113.7", BODY));
        }
        verify(recorder, times(WebVitalsController.PER_MINUTE)).record(eq("/producto/:id"), eq("mobile"),
                eq(Map.of("LCP", 1200d, "INP", 80d, "CLS", 0d, "TTFB", 300d)));
        // El límite va antes de leer el cuerpo: incluso uno inválido recibe 429.
        assertThatThrownBy(() -> controller.collect(request("203.0.113.7", "{")))
                .isInstanceOf(TooManyRequestsException.class);
    }

    @Test
    void rejectsBodiesOverTheLimitEvenWithoutContentLength() {
        String big = BODY.replace("\"metrics\"", "\"pad\":\"" + "x".repeat(WebVitalsController.MAX_BODY_BYTES) + "\",\"metrics\"");
        MockHttpServletRequest http = request("203.0.113.8", big);
        http.removeHeader("Content-Length");
        assertThatThrownBy(() -> controller.collect(http)).isInstanceOf(BadRequestException.class);
        verify(recorder, never()).record(any(), any(), anyMap());
    }

    @Test
    void acceptsOnlyRouteTemplatesWithoutDigits() {
        assertThat(WebVitalsController.ROUTE.matcher("/").matches()).isTrue();
        assertThat(WebVitalsController.ROUTE.matcher("/portal/:storeId/equipo").matches()).isTrue();
        assertThat(WebVitalsController.ROUTE.matcher("/pedido/1234567890").matches()).isFalse();
        assertThat(WebVitalsController.ROUTE.matcher("/producto/:id?x=1").matches()).isFalse();
        assertThatThrownBy(() -> controller.collect(request("203.0.113.9", BODY.replace("/producto/:id", "/pedido/123"))))
                .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> controller.collect(request("203.0.113.9", BODY.replace("mobile", "tv"))))
                .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> controller.collect(request("203.0.113.9", "no es json")))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    void eachIpContributesABoundedNumberOfRoutesPerDay() throws Exception {
        String letters = "abcdefghijklmnopqrstuvwxyzabcdefghij";
        for (int i = 0; i <= WebVitalsController.ROUTES_PER_IP_PER_DAY; i++) {
            String route = "/r" + letters.charAt(i % 26) + letters.charAt(i / 26 + 1);
            controller.collect(request("198.51.100.4", BODY.replace("/producto/:id", route)));
        }
        verify(recorder, times(WebVitalsController.ROUTES_PER_IP_PER_DAY)).record(any(), any(), anyMap());
    }
}
