package com.agriconnentor;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.boot.env.YamlPropertySourceLoader;

class TestDatabaseConfigurationTest {

	@Test
	void testProfileUsesOnlyTheDedicatedTestDatabaseAndUser() throws Exception {
		var source = new YamlPropertySourceLoader()
				.load("application-test", new ClassPathResource("application-test.yml"))
				.getFirst();

		assertEquals("jdbc:postgresql://localhost:5432/agriconnentor_test",
				source.getProperty("spring.datasource.url"));
		assertEquals("agriconnentor_test", source.getProperty("spring.datasource.username"));
		assertEquals("${TEST_DB_PASSWORD}", source.getProperty("spring.datasource.password"));
	}
}
