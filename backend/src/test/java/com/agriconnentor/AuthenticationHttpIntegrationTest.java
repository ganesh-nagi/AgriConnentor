package com.agriconnentor;

import static org.junit.jupiter.api.Assertions.*;

import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
class AuthenticationHttpIntegrationTest {
    @LocalServerPort int port;
    @Autowired JdbcTemplate jdbc;
    @Autowired PasswordEncoder passwordEncoder;

    @Test
    void realHttpLoginRotatesPresentedSessionAndPersistsAuthentication() throws Exception {
        String suffix=UUID.randomUUID().toString().replace("-","");
        String email="http."+suffix+"@example.test";
        String password="TestFarm"+suffix.substring(0,8)+"9";
        long userId=jdbc.queryForObject("insert into users(email,password_hash,full_name) values (?,?,?) returning id",
            Long.class,email,passwordEncoder.encode(password),"HTTP Session Test");
        jdbc.update("insert into user_roles(user_id,role) values (?,'BUYER')",userId);
        jdbc.update("insert into user_profiles(user_id) values (?)",userId);

        try {
            CookieManager cookies=new CookieManager(null,CookiePolicy.ACCEPT_ALL);
            HttpClient client=HttpClient.newBuilder().cookieHandler(cookies).build();
            HttpResponse<String> bootstrap=client.send(HttpRequest.newBuilder(uri("/api/v1/auth/csrf")).GET().build(),
                HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            assertEquals(200,bootstrap.statusCode());
            String preAuthenticationSession=sessionCookie(cookies);
            String token=bootstrap.body().replaceAll(".*\\\"token\\\":\\\"([^\\\"]+)\\\".*","$1");
            assertNotEquals(bootstrap.body(),token,"CSRF bootstrap must return its token");

            HttpResponse<String> login=client.send(HttpRequest.newBuilder(uri("/api/v1/auth/login"))
                .header("Content-Type","application/json").header("X-XSRF-TOKEN",token)
                .POST(HttpRequest.BodyPublishers.ofString("{\"email\":\""+email+"\",\"password\":\""+password+"\"}"))
                .build(),HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            assertEquals(200,login.statusCode(),"login must accept the JSON bootstrap token");
            assertFalse(preAuthenticationSession.equals(sessionCookie(cookies)),"authentication must rotate the presented session cookie");

            HttpResponse<String> currentUser=client.send(HttpRequest.newBuilder(uri("/api/v1/auth/me")).GET().build(),
                HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            assertEquals(200,currentUser.statusCode());
            assertTrue(currentUser.body().contains(email));

            HttpResponse<String> refreshed=client.send(HttpRequest.newBuilder(uri("/api/v1/auth/csrf")).GET().build(),
                HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            assertEquals(200,refreshed.statusCode());
            String postLoginToken=csrfToken(refreshed.body());
            assertNotEquals(token,postLoginToken,"login must invalidate the pre-authentication CSRF token");
            HttpResponse<String> logout=client.send(HttpRequest.newBuilder(uri("/api/v1/auth/logout"))
                .header("X-XSRF-TOKEN",postLoginToken).POST(HttpRequest.BodyPublishers.noBody()).build(),
                HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            assertEquals(204,logout.statusCode());
            HttpResponse<String> afterLogout=client.send(HttpRequest.newBuilder(uri("/api/v1/auth/me")).GET().build(),
                HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            assertEquals(401,afterLogout.statusCode());
        } finally {
            jdbc.update("delete from user_roles where user_id=?",userId);
            jdbc.update("delete from user_profiles where user_id=?",userId);
            jdbc.update("delete from users where id=?",userId);
        }
    }

    private URI uri(String path) { return URI.create("http://127.0.0.1:"+port+path); }

    private static String sessionCookie(CookieManager manager) {
        return manager.getCookieStore().getCookies().stream()
            .filter(cookie->cookie.getName().equals("JSESSIONID"))
            .map(java.net.HttpCookie::getValue).findFirst().orElseThrow();
    }

    private static String csrfToken(String json) {
        java.util.regex.Matcher matcher=java.util.regex.Pattern.compile("\\\"token\\\":\\\"([^\\\"]+)\\\"").matcher(json);
        if(!matcher.find())throw new AssertionError("CSRF bootstrap did not return its JSON token");
        return matcher.group(1);
    }
}
