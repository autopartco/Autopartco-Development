package com.autopartco.backend;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;

import org.junit.jupiter.api.Test;
import org.springdoc.webmvc.api.OpenApiWebMvcResource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import com.autopartco.backend.support.CoreSchema;
import com.autopartco.backend.support.OpenApiNormalizer;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.SerializationFeature;
import tools.jackson.databind.node.ObjectNode;

/**
 * Contrato OpenAPI versionado (ADR 0013). Genera la especificación con springdoc y la compara con
 * {@code docs/api/openapi.json}; si difiere, falla. Para regenerarla:
 * {@code ./mvnw test -Dtest=OpenApiContractTest -Dopenapi.write=true}. En ejecución springdoc está desactivado. Los nombres
 * y los campos obligatorios los fija {@link OpenApiNormalizer}.
 */
@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest(properties = {
		"spring.jpa.hibernate.ddl-auto=none",
		"spring.modulith.events.jdbc.schema-initialization.enabled=true",
		"springdoc.api-docs.enabled=true",
		"springdoc.use-fqn=true"
})
@ActiveProfiles("test")
class OpenApiContractTest {

	static final Path SPEC = Path.of("..", "docs", "api", "openapi.json");

	@Container
	static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(CoreSchema.IMAGE)
			.withDatabaseName("autopartco_openapi_test");

	@DynamicPropertySource
	static void datasource(DynamicPropertyRegistry registry) {
		registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
		registry.add("spring.datasource.username", POSTGRES::getUsername);
		registry.add("spring.datasource.password", POSTGRES::getPassword);
	}

	@Autowired
	private OpenApiWebMvcResource openApi;

	@Test
	void versionedSpecMatchesTheCode() throws Exception {
		MockHttpServletRequest request = new MockHttpServletRequest("GET", "/v3/api-docs");
		request.setScheme("https");
		request.setServerName("api.autopartco.co");
		request.setServerPort(443);
		byte[] raw = openApi.openapiJson(request, "/v3/api-docs", Locale.forLanguageTag("es-CO"));

		ObjectMapper json = new ObjectMapper();
		JsonNode spec = json.readTree(raw);
		ObjectNode root = (ObjectNode) spec;
		root.remove("servers");
		OpenApiNormalizer.normalize(root);
		String generated = json.writer(SerializationFeature.INDENT_OUTPUT).writeValueAsString(spec)
				.replace("\r\n", "\n") + "\n";

		assertTrue(spec.path("paths").size() > 50, "La especificación debe incluir los endpoints de la API.");
		if (Boolean.getBoolean("openapi.write")) {
			Files.createDirectories(SPEC.getParent());
			Files.writeString(SPEC, generated, StandardCharsets.UTF_8);
			return;
		}
		String versioned = Files.exists(SPEC)
				? Files.readString(SPEC, StandardCharsets.UTF_8).replace("\r\n", "\n")
				: "";
		assertEquals(versioned, generated, "docs/api/openapi.json no está al día. Regenérala con "
				+ "./mvnw test -Dtest=OpenApiContractTest -Dopenapi.write=true");
	}
}
