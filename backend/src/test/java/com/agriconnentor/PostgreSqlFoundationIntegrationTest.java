package com.agriconnentor;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest
@ActiveProfiles("test")
class PostgreSqlFoundationIntegrationTest {

	@Autowired
	private JdbcTemplate jdbcTemplate;

	@Test
	void testProfileMigratesOnlyTheDedicatedDatabase() {
		assertEquals("agriconnentor_test",
				jdbcTemplate.queryForObject("SELECT current_database()", String.class));
		assertEquals("agriconnentor_test",
				jdbcTemplate.queryForObject("SELECT current_user", String.class));
		Integer appliedBaseline = jdbcTemplate.queryForObject(
				"SELECT count(*) FROM flyway_schema_history WHERE version = '1' AND success",
				Integer.class);
		assertTrue(appliedBaseline != null && appliedBaseline == 1,
				"The M01 Flyway baseline must be applied exactly once");
	}
}
