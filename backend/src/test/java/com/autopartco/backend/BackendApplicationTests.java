package com.autopartco.backend;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.env.Environment;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import jakarta.validation.Validator;

import com.autopartco.backend.core.identity.web.LoginRequest;
import com.autopartco.backend.support.CoreSchema;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Contexto completo contra un Postgres desechable (Testcontainers): nunca contra la BD del {@code .env}.
 * Las propiedades dinámicas tienen precedencia sobre el {@code .env} y las variables de entorno. La tabla
 * {@code event_publication} la crea Spring Modulith en el contenedor; Hibernate no emite DDL.
 */
@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest(properties = {
		"spring.jpa.hibernate.ddl-auto=none",
		"spring.modulith.events.jdbc.schema-initialization.enabled=true"
})
@ActiveProfiles("test")
class BackendApplicationTests {

	private static final String DATABASE = "autopartco_context_test";

	@Container
	static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(CoreSchema.IMAGE).withDatabaseName(DATABASE);

	@DynamicPropertySource
	static void datasource(DynamicPropertyRegistry registry) {
		registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
		registry.add("spring.datasource.username", POSTGRES::getUsername);
		registry.add("spring.datasource.password", POSTGRES::getPassword);
	}

	@Autowired
	private Environment environment;

	@Autowired
	private CorsConfigurationSource corsConfigurationSource;

	@Test
	void usesIsolatedDatabaseAndNeverRunsDdl() {
		assertEquals("none", environment.getProperty("spring.jpa.hibernate.ddl-auto"));
		assertEquals(POSTGRES.getJdbcUrl(), environment.getProperty("spring.datasource.url"));
		assertTrue(environment.getProperty("spring.datasource.url").contains("/" + DATABASE));
	}

	@Autowired
	private Validator validator;

	@Test
	void contextLoads() {
	}

	@Test
	void allowsFrontendCorsPreflightForAuthentication() {
		MockHttpServletRequest request = new MockHttpServletRequest("OPTIONS", "/api/v1/auth/login");
		CorsConfiguration configuration = corsConfigurationSource.getCorsConfiguration(request);

		assertNotNull(configuration);
		assertTrue(configuration.getAllowedOrigins().contains("http://localhost:5173"));
		assertTrue(configuration.getAllowedMethods().contains("POST"));
		// La cookie HttpOnly del refresh token exige credenciales en CORS (orígenes explícitos, sin comodín).
		assertEquals(Boolean.TRUE, configuration.getAllowCredentials());
	}

	@Test
	void loginAcceptsPasswordsShorterThanRegistrationPolicy() {
		assertTrue(validator.validate(new LoginRequest("user@example.com", "short")).isEmpty());
	}


	@Autowired
	private ApplicationContext context;

	@Test
	void doesNotServeTheOpenApiSpec() {
		// ADR 0013: springdoc solo genera docs/api/openapi.json en OpenApiContractTest; nunca expone /v3/api-docs.
		assertFalse(context.getBeanNamesForType(org.springdoc.webmvc.api.OpenApiWebMvcResource.class).length > 0);
	}
}
