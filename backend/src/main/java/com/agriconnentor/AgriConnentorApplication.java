package com.agriconnentor;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class AgriConnentorApplication {

	public static void main(String[] args) {
		SpringApplication.run(AgriConnentorApplication.class, args);
	}

}
