package com.autopartco.backend.shared.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import jakarta.servlet.FilterChain;
import tools.jackson.databind.json.JsonMapper;

class StoreApplicationUploadGateTest {

    private static final String PATH = ApiPaths.BASE + "/store-applications";

    private final StoreApplicationUploadGate gate = new StoreApplicationUploadGate(JsonMapper.builder().build(), 1);

    private static MockHttpServletRequest post(String path) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", path);
        request.setContentType("multipart/form-data; boundary=x");
        return request;
    }

    @Test
    void rejectsASecondConcurrentApplicationWith429WithoutReadingTheBody() throws Exception {
        MockHttpServletResponse inner = new MockHttpServletResponse();
        AtomicInteger reachedController = new AtomicInteger();
        // Mientras la primera solicitud sigue dentro de la cadena, llega otra.
        FilterChain first = (request, response) -> {
            reachedController.incrementAndGet();
            gate.doFilter(post(PATH), inner, (req, res) -> reachedController.incrementAndGet());
        };

        MockHttpServletResponse outer = new MockHttpServletResponse();
        gate.doFilter(post(PATH), outer, first);

        assertThat(outer.getStatus()).isEqualTo(200);
        assertThat(reachedController).hasValue(1);
        assertThat(inner.getStatus()).isEqualTo(429);
        assertThat(inner.getHeader("Retry-After")).isEqualTo(StoreApplicationUploadGate.RETRY_AFTER_SECONDS);
        assertThat(inner.getContentAsString()).contains("\"code\":\"" + StoreApplicationUploadGate.ERROR_CODE + "\"");
    }

    @Test
    void releasesThePermitWhenTheRequestFails() throws Exception {
        assertThatThrownBy(() -> gate.doFilter(post(PATH), new MockHttpServletResponse(), (req, res) -> {
            throw new IllegalStateException("fallo del controlador");
        })).isInstanceOf(IllegalStateException.class);

        MockHttpServletResponse next = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        gate.doFilter(post(PATH), next, chain);

        assertThat(next.getStatus()).isEqualTo(200);
        assertThat(chain.getRequest()).isNotNull();
    }

    @Test
    void doesNotLimitOtherRoutesOrMethods() throws Exception {
        AtomicReference<Integer> innerStatus = new AtomicReference<>();
        FilterChain holdingPermit = (request, response) -> {
            MockHttpServletResponse other = new MockHttpServletResponse();
            gate.doFilter(post(ApiPaths.BASE + "/me/store-applications/1/setup"), other, new MockFilterChain());
            MockHttpServletResponse get = new MockHttpServletResponse();
            gate.doFilter(new MockHttpServletRequest("GET", PATH), get, new MockFilterChain());
            innerStatus.set(Math.max(other.getStatus(), get.getStatus()));
        };

        gate.doFilter(post(PATH), new MockHttpServletResponse(), holdingPermit);

        assertThat(innerStatus.get()).isEqualTo(200);
    }

    @Test
    void requiresAtLeastOnePermit() {
        assertThatThrownBy(() -> new StoreApplicationUploadGate(JsonMapper.builder().build(), 0))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
