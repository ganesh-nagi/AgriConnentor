package com.agriconnentor;

import static org.hamcrest.Matchers.is;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.agriconnentor.profile.ProfileController;
import java.math.BigDecimal;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

class DashboardMetricsTest {
    private JdbcTemplate jdbc;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        jdbc = mock(JdbcTemplate.class);
        ProfileController controller = new ProfileController(jdbc);
        mockMvc = MockMvcBuilders.standaloneSetup(controller).build();
    }

    @Test
    void sellerDashboardReturnsServerComputedMetrics() throws Exception {
        stubUserId("seller@example.test", 10L);
        when(jdbc.queryForMap(argThat((String sql) -> sql != null && sql.contains("from produce_listings where seller_id=?")), eq(10L)))
            .thenReturn(Map.of("activeListings", 4L, "totalListings", 7L));
        when(jdbc.queryForMap(argThat((String sql) -> sql != null && sql.contains("from orders where seller_id=?")), eq(10L)))
            .thenReturn(Map.of("salesOrders", 5L, "grossSalesAmount", new BigDecimal("18500.50")));
        when(jdbc.queryForObject(argThat((String sql) -> sql != null && sql.contains("from offers o join produce_listings")), eq(Long.class), eq(10L)))
            .thenReturn(3L);
        when(jdbc.queryForObject(argThat((String sql) -> sql != null && sql.contains("from agreements a where a.seller_id=?")), eq(Long.class), eq(10L)))
            .thenReturn(2L);
        when(jdbc.queryForObject(argThat((String sql) -> sql != null && sql.contains("from payment_obligations where payer_user_id=?")), eq(Long.class), eq(10L)))
            .thenReturn(1L);

        Authentication auth = new TestingAuthenticationToken("seller@example.test", "n/a", "ROLE_SELLER");
        mockMvc.perform(get("/api/v1/dashboard/seller").principal(auth))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.role", is("SELLER")))
            .andExpect(jsonPath("$.activeListings", is(4)))
            .andExpect(jsonPath("$.totalListings", is(7)))
            .andExpect(jsonPath("$.pendingOffers", is(3)))
            .andExpect(jsonPath("$.agreementsToConfirm", is(2)))
            .andExpect(jsonPath("$.salesOrders", is(5)))
            .andExpect(jsonPath("$.paymentsDue", is(1)))
            .andExpect(jsonPath("$.grossSalesAmount", is(18500.50)));
    }

    @Test
    void buyerDashboardReturnsServerComputedMetrics() throws Exception {
        stubUserId("buyer@example.test", 20L);
        when(jdbc.queryForObject(argThat((String sql) -> sql != null && sql.contains("available_quantity>0") && sql.contains("seller_id<>?")), eq(Long.class), eq(20L)))
            .thenReturn(19L);
        when(jdbc.queryForMap(argThat((String sql) -> sql != null && sql.contains("from offers where buyer_id=?")), eq(20L)))
            .thenReturn(Map.of("submittedOffers", 6L, "activeReservations", 2L));
        when(jdbc.queryForObject(argThat((String sql) -> sql != null && sql.contains("from agreements a where a.buyer_id=?")), eq(Long.class), eq(20L)))
            .thenReturn(1L);
        when(jdbc.queryForMap(argThat((String sql) -> sql != null && sql.contains("from orders where buyer_id=?")), eq(20L)))
            .thenReturn(Map.of("purchases", 8L, "activeDeliveries", 3L));
        when(jdbc.queryForObject(argThat((String sql) -> sql != null && sql.contains("from payment_obligations where payer_user_id=?")), eq(Long.class), eq(20L)))
            .thenReturn(4L);

        Authentication auth = new TestingAuthenticationToken("buyer@example.test", "n/a", "ROLE_BUYER");
        mockMvc.perform(get("/api/v1/dashboard/buyer").principal(auth))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.role", is("BUYER")))
            .andExpect(jsonPath("$.message", is("Your buyer workspace is ready.")))
            .andExpect(jsonPath("$.availableListings", is(19)))
            .andExpect(jsonPath("$.submittedOffers", is(6)))
            .andExpect(jsonPath("$.activeReservations", is(2)))
            .andExpect(jsonPath("$.agreementsToConfirm", is(1)))
            .andExpect(jsonPath("$.purchases", is(8)))
            .andExpect(jsonPath("$.activeDeliveries", is(3)))
            .andExpect(jsonPath("$.paymentsDue", is(4)));
    }

    @Test
    void transporterDashboardReturnsServerComputedMetrics() throws Exception {
        stubUserId("transporter@example.test", 30L);
        when(jdbc.queryForObject(argThat((String sql) -> sql != null && sql.contains("from transporter_profiles where user_id=?")), eq(String.class), eq(30L)))
            .thenReturn("AVAILABLE");
        when(jdbc.queryForMap(argThat((String sql) -> sql != null && sql.contains("from vehicles where transporter_user_id=?")), eq(30L)))
            .thenReturn(Map.of("vehicles", 5L, "vehiclesAvailable", 4L));
        when(jdbc.queryForObject(argThat((String sql) -> sql != null && sql.contains("from transport_assignments where transporter_user_id=?")), eq(Long.class), eq(30L)))
            .thenReturn(2L);
        when(jdbc.queryForMap(argThat((String sql) -> sql != null && sql.contains("from shipments s join transport_assignments")), eq(30L)))
            .thenReturn(Map.of("activeDeliveries", 3L, "completedDeliveries", 11L));
        when(jdbc.queryForObject(argThat((String sql) -> sql != null && sql.contains("from payment_obligations where payee_user_id=? and kind='TRANSPORT'")), eq(Long.class), eq(30L)))
            .thenReturn(2L);

        Authentication auth = new TestingAuthenticationToken("transporter@example.test", "n/a", "ROLE_TRANSPORTER");
        mockMvc.perform(get("/api/v1/dashboard/transporter").principal(auth))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.role", is("TRANSPORTER")))
            .andExpect(jsonPath("$.message", is("Transporter profile workspace")))
            .andExpect(jsonPath("$.availabilityStatus", is("AVAILABLE")))
            .andExpect(jsonPath("$.vehicles", is(5)))
            .andExpect(jsonPath("$.vehiclesAvailable", is(4)))
            .andExpect(jsonPath("$.assignmentsToReview", is(2)))
            .andExpect(jsonPath("$.activeDeliveries", is(3)))
            .andExpect(jsonPath("$.completedDeliveries", is(11)))
            .andExpect(jsonPath("$.freightDue", is(2)));
    }

    @Test
    void bothDashboardCombinesSellerAndBuyerMetrics() throws Exception {
        stubUserId("both@example.test", 40L);
        when(jdbc.queryForMap(anyString(), eq(40L))).thenAnswer(invocation -> {
            String sql = invocation.getArgument(0);
            if (sql.contains("from produce_listings where seller_id=?")) {
                return Map.of("activeListings", 2L, "totalListings", 3L);
            }
            if (sql.contains("from orders where seller_id=?")) {
                return Map.of("salesOrders", 1L, "grossSalesAmount", BigDecimal.ZERO);
            }
            if (sql.contains("from offers where buyer_id=?")) {
                return Map.of("submittedOffers", 3L, "activeReservations", 1L);
            }
            if (sql.contains("from orders where buyer_id=?")) {
                return Map.of("purchases", 2L, "activeDeliveries", 1L);
            }
            return Map.of();
        });
        when(jdbc.queryForObject(argThat((String sql) -> sql != null && sql.contains("available_quantity>0") && sql.contains("seller_id<>?")), eq(Long.class), eq(40L)))
            .thenReturn(12L);
        when(jdbc.queryForObject(argThat((String sql) -> sql != null && sql.contains("from offers o join produce_listings")), eq(Long.class), eq(40L)))
            .thenReturn(2L);
        when(jdbc.queryForObject(argThat((String sql) -> sql != null && sql.contains("from agreements a where a.seller_id=?")), eq(Long.class), eq(40L)))
            .thenReturn(1L);
        when(jdbc.queryForObject(argThat((String sql) -> sql != null && sql.contains("from agreements a where a.buyer_id=?")), eq(Long.class), eq(40L)))
            .thenReturn(0L);
        when(jdbc.queryForObject(argThat((String sql) -> sql != null && sql.contains("from payment_obligations where payer_user_id=?")), eq(Long.class), eq(40L)))
            .thenReturn(2L);

        Authentication auth = new TestingAuthenticationToken("both@example.test", "n/a", "ROLE_SELLER", "ROLE_BUYER");
        mockMvc.perform(get("/api/v1/dashboard/both").principal(auth))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.role", is("SELLER_BUYER")))
            .andExpect(jsonPath("$.seller.role", is("SELLER")))
            .andExpect(jsonPath("$.seller.activeListings", is(2)))
            .andExpect(jsonPath("$.seller.pendingOffers", is(2)))
            .andExpect(jsonPath("$.seller.grossSalesAmount", is(0)))
            .andExpect(jsonPath("$.buyer.role", is("BUYER")))
            .andExpect(jsonPath("$.buyer.availableListings", is(12)))
            .andExpect(jsonPath("$.buyer.submittedOffers", is(3)))
            .andExpect(jsonPath("$.buyer.purchases", is(2)));
    }

    private void stubUserId(String email, long userId) {
        when(jdbc.queryForObject("select id from users where email=?", Long.class, email)).thenReturn(userId);
    }
}
