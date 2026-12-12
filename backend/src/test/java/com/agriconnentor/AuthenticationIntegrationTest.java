package com.agriconnentor;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import static org.junit.jupiter.api.Assertions.*;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class AuthenticationIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;

    @Test
    void registrationSessionCsrfAuthorizationAndLogoutWorkWithoutReturningHash() throws Exception {
        String suffix=UUID.randomUUID().toString().replace("-","");
        String email="seller."+suffix+"@example.test";
        String password="TestFarm"+suffix.substring(0,8)+"9";
        String registration="""
            {"email":"%s","password":"%s","fullName":"Test Seller","accountType":"SELLER"}
            """.formatted(email,password);

        mvc.perform(post("/api/v1/auth/register").with(SecurityMockMvcRequestPostProcessors.csrf())
                .contentType(MediaType.APPLICATION_JSON).content(registration))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.passwordHash").doesNotExist())
            .andExpect(jsonPath("$.roles[0]").value("SELLER"));

        String hash=jdbc.queryForObject("select password_hash from users where email=?",String.class,email);
        org.junit.jupiter.api.Assertions.assertNotEquals(password,hash);
        org.junit.jupiter.api.Assertions.assertTrue(hash.startsWith("$2"));

        String login="""
            {"email":"%s","password":"%s"}
            """.formatted(email,password);
        var result=mvc.perform(post("/api/v1/auth/login").with(SecurityMockMvcRequestPostProcessors.csrf())
                .contentType(MediaType.APPLICATION_JSON).content(login))
            .andExpect(status().isOk()).andExpect(jsonPath("$.id").isNumber())
            .andReturn();
        MockHttpSession session=(MockHttpSession)result.getRequest().getSession(false);
        mvc.perform(get("/api/v1/auth/me").session(session)).andExpect(status().isOk()).andExpect(jsonPath("$.email").value(email));
        mvc.perform(get("/api/v1/dashboard/buyer").session(session)).andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/auth/logout").session(session).with(SecurityMockMvcRequestPostProcessors.csrf()))
            .andExpect(status().isNoContent());
        mvc.perform(get("/api/v1/auth/me").session(session)).andExpect(status().isUnauthorized());
    }

    @Test
    void missingCsrfAndPublicAdministratorRegistrationAreRejected() throws Exception {
        mvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content("{}"))
            .andExpect(status().isForbidden());
        String body="""
            {"email":"admin@example.test","password":"TestPassword9876","fullName":"Fake Admin","accountType":"ADMIN"}
            """;
        mvc.perform(post("/api/v1/auth/register").with(SecurityMockMvcRequestPostProcessors.csrf())
                .contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isBadRequest());
    }

    @Test
    void loginWithExistingSessionRotatesIdAndPersistsAuthentication() throws Exception {
        String suffix=UUID.randomUUID().toString().replace("-","");
        String email="existing."+suffix+"@example.test";
        String password="TestFarm"+suffix.substring(0,8)+"9";
        register(email,password,"SELLER");

        MockHttpSession existing=new MockHttpSession();
        String oldSessionId=existing.getId();
        var result=mvc.perform(post("/api/v1/auth/login").session(existing)
                .with(validRequestedSession(existing))
                .with(SecurityMockMvcRequestPostProcessors.csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(loginJson(email,password)))
            .andExpect(status().isOk()).andReturn();

        MockHttpSession authenticated=(MockHttpSession)result.getRequest().getSession(false);
        assertNotNull(authenticated);
        assertNotEquals(oldSessionId,authenticated.getId(),"login must rotate a pre-existing session id");
        mvc.perform(get("/api/v1/auth/me").session(authenticated))
            .andExpect(status().isOk()).andExpect(jsonPath("$.email").value(email));
    }

    @Test
    void invalidCredentialsDoNotCreateAnAuthenticatedSession() throws Exception {
        String suffix=UUID.randomUUID().toString().replace("-","");
        String email="invalid."+suffix+"@example.test";
        String password="TestFarm"+suffix.substring(0,8)+"9";
        register(email,password,"BUYER");

        var result=mvc.perform(post("/api/v1/auth/login")
                .with(SecurityMockMvcRequestPostProcessors.csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(loginJson(email,"WrongPassword9876")))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.code").value("AUTHENTICATION_REQUIRED")).andReturn();

        assertNull(result.getRequest().getSession(false));
        mvc.perform(get("/api/v1/auth/me")).andExpect(status().isUnauthorized());
    }

    @Test
    void invalidCsrfTokenIsRejected() throws Exception {
        mvc.perform(post("/api/v1/auth/register")
                .with(SecurityMockMvcRequestPostProcessors.csrf().useInvalidToken())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void allFourPublicAccountTypesCanAuthenticateWithOnlyTheirAssignedRoles() throws Exception {
        String[][] accounts={{"SELLER","SELLER"},{"BUYER","BUYER"},{"SELLER_BUYER","BUYER,SELLER"},{"TRANSPORTER","TRANSPORTER"}};
        for(String[] account:accounts){
            String suffix=UUID.randomUUID().toString().replace("-","");
            String email=account[0].toLowerCase()+"."+suffix+"@example.test";
            String password="TestFarm"+suffix.substring(0,8)+"9";
            register(email,password,account[0]);
            var login=mvc.perform(post("/api/v1/auth/login")
                    .with(SecurityMockMvcRequestPostProcessors.csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(loginJson(email,password)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.passwordHash").doesNotExist())
                .andReturn();
            MockHttpSession session=(MockHttpSession)login.getRequest().getSession(false);
            assertNotNull(session);
            mvc.perform(get("/api/v1/auth/me").session(session))
                .andExpect(status().isOk()).andExpect(jsonPath("$.email").value(email));
            String[] roles=account[1].split(",");
            for(int index=0;index<roles.length;index++)
                mvc.perform(get("/api/v1/auth/me").session(session))
                    .andExpect(jsonPath("$.roles["+index+"]").value(roles[index]));
        }
    }

    @Test
    void profileReadAndUpdateAreScopedToTheCurrentlyAuthenticatedSession() throws Exception {
        String suffix=UUID.randomUUID().toString().replace("-","");
        String sellerEmail="profile-seller."+suffix+"@example.test";
        String buyerEmail="profile-buyer."+suffix+"@example.test";
        String sellerPassword="TestFarm"+suffix.substring(0,8)+"9";
        String buyerPassword="TestBuyer"+suffix.substring(0,8)+"9";
        register(sellerEmail,sellerPassword,"SELLER");
        register(buyerEmail,buyerPassword,"BUYER");
        MockHttpSession sellerSession=(MockHttpSession)mvc.perform(post("/api/v1/auth/login")
                .with(SecurityMockMvcRequestPostProcessors.csrf()).contentType(MediaType.APPLICATION_JSON)
                .content(loginJson(sellerEmail,sellerPassword))).andExpect(status().isOk()).andReturn().getRequest().getSession(false);
        MockHttpSession buyerSession=(MockHttpSession)mvc.perform(post("/api/v1/auth/login")
                .with(SecurityMockMvcRequestPostProcessors.csrf()).contentType(MediaType.APPLICATION_JSON)
                .content(loginJson(buyerEmail,buyerPassword))).andExpect(status().isOk()).andReturn().getRequest().getSession(false);

        mvc.perform(get("/api/v1/profile").session(sellerSession))
            .andExpect(status().isOk()).andExpect(jsonPath("$.fullName").value("Test User"));
        mvc.perform(get("/api/v1/profile").session(buyerSession))
            .andExpect(status().isOk()).andExpect(jsonPath("$.fullName").value("Test User"));

        String update="""
            {"fullName":"Updated Seller","phone":"","addressLine":"Farm Road","district":"Eluru","state":"Andhra Pradesh","pincode":"534001","latitude":null,"longitude":null,"businessName":"Seller Farm","businessDescription":"Profile ownership test"}
            """;
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch("/api/v1/profile")
                .session(sellerSession).with(SecurityMockMvcRequestPostProcessors.csrf())
                .contentType(MediaType.APPLICATION_JSON).content(update))
            .andExpect(status().isOk()).andExpect(jsonPath("$.fullName").value("Updated Seller"));
        mvc.perform(get("/api/v1/profile").session(buyerSession))
            .andExpect(status().isOk()).andExpect(jsonPath("$.fullName").value("Test User"));
    }

    private void register(String email,String password,String accountType) throws Exception {
        String registration="""
            {"email":"%s","password":"%s","fullName":"Test User","accountType":"%s"}
            """.formatted(email,password,accountType);
        mvc.perform(post("/api/v1/auth/register").with(SecurityMockMvcRequestPostProcessors.csrf())
                .contentType(MediaType.APPLICATION_JSON).content(registration))
            .andExpect(status().isCreated()).andExpect(jsonPath("$.passwordHash").doesNotExist());
    }

    private static String loginJson(String email,String password) {
        return """
            {"email":"%s","password":"%s"}
            """.formatted(email,password);
    }

    private static RequestPostProcessor validRequestedSession(MockHttpSession session) {
        return request -> {
            request.setRequestedSessionId(session.getId());
            request.setRequestedSessionIdValid(true);
            request.setRequestedSessionIdFromCookie(true);
            return request;
        };
    }
}
