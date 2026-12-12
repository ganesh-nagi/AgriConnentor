package com.agriconnentor;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;
import com.agriconnentor.security.AuthPolicy;

class AuthPolicyTest {
    @Test void acceptsOnlyTheFourPublicRoleSets(){
        assertEquals(java.util.List.of("SELLER"),AuthPolicy.rolesFor("SELLER"));
        assertEquals(java.util.List.of("BUYER"),AuthPolicy.rolesFor("BUYER"));
        assertEquals(java.util.List.of("SELLER","BUYER"),AuthPolicy.rolesFor("SELLER_BUYER"));
        assertEquals(java.util.List.of("TRANSPORTER"),AuthPolicy.rolesFor("TRANSPORTER"));
        assertThrows(IllegalArgumentException.class,()->AuthPolicy.rolesFor("ADMIN"));
        assertThrows(IllegalArgumentException.class,()->AuthPolicy.rolesFor("SELLER_ADMIN"));
    }
    @Test void enforcesPasswordUtf8ByteLimitAndComposition(){
        assertDoesNotThrow(()->AuthPolicy.validatePassword("FarmSecure123"));
        assertThrows(IllegalArgumentException.class,()->AuthPolicy.validatePassword("onlyletters"));
        assertThrows(IllegalArgumentException.class,()->AuthPolicy.validatePassword("1234567890"));
        assertThrows(IllegalArgumentException.class,()->AuthPolicy.validatePassword("Farm12345"));
        assertThrows(IllegalArgumentException.class,()->AuthPolicy.validatePassword("A1".repeat(37)));
    }
}
