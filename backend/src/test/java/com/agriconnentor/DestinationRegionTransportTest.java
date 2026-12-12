package com.agriconnentor;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.agriconnentor.trading.TradingController;
import com.agriconnentor.trading.TradingController.AgreementInput;
import com.agriconnentor.transport.TransportController;
import java.math.BigDecimal;
import java.sql.Date;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.ArgumentMatchers;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.server.ResponseStatusException;

class DestinationRegionTransportTest {

    private JdbcTemplate jdbc;
    private TradingController trading;
    private TransportController transport;
    private Authentication auth;

    @BeforeEach
    void setUp() {
        jdbc = mock(JdbcTemplate.class);
        trading = new TradingController(jdbc);
        transport = new TransportController(jdbc);
        auth = new TestingAuthenticationToken("actor@example.test", "n/a");
    }

    @Test
    void editAgreementRejectsHalfProvidedDestinationRegionPair() {
        stubEditAgreementContext(10L, 1L, 2L, "Andhra Pradesh", "Eluru");

        AgreementInput missingDistrict = new AgreementInput(
            new BigDecimal("50.000"),
            new BigDecimal("35.00"),
            LocalDate.now().plusDays(2),
            "Buyer Yard",
            "Notes",
            "Telangana",
            "  "
        );
        ResponseStatusException ex1 = assertThrows(
            ResponseStatusException.class,
            () -> trading.editAgreement(10L, missingDistrict, auth)
        );
        assertEquals(HttpStatus.BAD_REQUEST, ex1.getStatusCode());

        AgreementInput missingState = new AgreementInput(
            new BigDecimal("50.000"),
            new BigDecimal("35.00"),
            LocalDate.now().plusDays(2),
            "Buyer Yard",
            "Notes",
            null,
            "Hyderabad"
        );
        ResponseStatusException ex2 = assertThrows(
            ResponseStatusException.class,
            () -> trading.editAgreement(10L, missingState, auth)
        );
        assertEquals(HttpStatus.BAD_REQUEST, ex2.getStatusCode());
    }

    @Test
    void editAgreementPreservesExistingDestinationWhenOmittedAndClearsWhenBothBlank() {
        stubEditAgreementContext(10L, 1L, 2L, "Andhra Pradesh", "Eluru");

        AgreementInput omitted = new AgreementInput(
            new BigDecimal("50.000"),
            new BigDecimal("35.00"),
            LocalDate.now().plusDays(2),
            "Buyer Yard",
            "Notes",
            null,
            null
        );
        trading.editAgreement(10L, omitted, auth);

        verify(jdbc).update(
            argThat(sql -> sql.startsWith("update agreements set negotiated_quantity=?")),
            eq(new BigDecimal("50.000")),
            eq(new BigDecimal("35.00")),
            any(LocalDate.class),
            eq("Buyer Yard"),
            eq("Andhra Pradesh"),
            eq("Eluru"),
            eq("Notes"),
            eq(2),
            eq(10L)
        );

        reset(jdbc);
        stubEditAgreementContext(10L, 1L, 2L, "Andhra Pradesh", "Eluru");
        AgreementInput bothBlank = new AgreementInput(
            new BigDecimal("50.000"),
            new BigDecimal("35.00"),
            LocalDate.now().plusDays(2),
            "Buyer Yard",
            "Notes",
            " ",
            ""
        );
        trading.editAgreement(10L, bothBlank, auth);

        verify(jdbc).update(
            argThat(sql -> sql.startsWith("update agreements set negotiated_quantity=?")),
            eq(new BigDecimal("50.000")),
            eq(new BigDecimal("35.00")),
            any(LocalDate.class),
            eq("Buyer Yard"),
            isNull(),
            isNull(),
            eq("Notes"),
            eq(2),
            eq(10L)
        );
    }

    @Test
    void editAgreementTrimsAndPersistsValidDestinationPair() {
        stubEditAgreementContext(10L, 1L, 2L, null, null);

        AgreementInput valid = new AgreementInput(
            new BigDecimal("50.000"),
            new BigDecimal("35.00"),
            LocalDate.now().plusDays(2),
            "Buyer Yard",
            "Notes",
            " Telangana ",
            " Hyderabad "
        );
        trading.editAgreement(10L, valid, auth);

        verify(jdbc).update(
            argThat(sql -> sql.startsWith("update agreements set negotiated_quantity=?")),
            eq(new BigDecimal("50.000")),
            eq(new BigDecimal("35.00")),
            any(LocalDate.class),
            eq("Buyer Yard"),
            eq("Telangana"),
            eq("Hyderabad"),
            eq("Notes"),
            eq(2),
            eq(10L)
        );
        verify(jdbc).update(
            argThat(sql -> sql.startsWith("insert into agreement_revisions(")),
            eq(10L),
            eq(2),
            eq(new BigDecimal("50.000")),
            eq(new BigDecimal("35.00")),
            eq("KG"),
            any(LocalDate.class),
            eq("Buyer Yard"),
            eq("Telangana"),
            eq("Hyderabad"),
            eq("Notes"),
            eq(2L)
        );
    }

    @Test
    void startAgreementDefaultsDestinationFromCompleteBuyerProfile() {
        stubStartAgreementContext(100L, 1L, 2L, List.of(Map.of("address_line", "Buyer Market Yard, Nizamabad", "state", " Telangana ", "district", " Nizamabad ")));

        trading.startAgreement(100L, auth);

        verify(jdbc).queryForObject(
            argThat(sql -> sql.startsWith("insert into agreements(")),
            eq(Long.class),
            eq(100L),
            eq(55L),
            eq(1L),
            eq(2L),
            eq(new BigDecimal("50.000")),
            eq(new BigDecimal("32.00")),
            eq("KG"),
            any(LocalDate.class),
            eq("Buyer Market Yard, Nizamabad"),
            eq("Telangana"),
            eq("Nizamabad")
        );
        verify(jdbc).update(
            argThat(sql -> sql.startsWith("insert into agreement_revisions(")),
            eq(77L),
            eq(1),
            eq(new BigDecimal("50.000")),
            eq(new BigDecimal("32.00")),
            eq("KG"),
            any(LocalDate.class),
            eq("Buyer Market Yard, Nizamabad"),
            eq("Telangana"),
            eq("Nizamabad"),
            isNull(),
            eq(2L)
        );
    }

    @Test
    void startAgreementFallsBackToNullDestinationWhenBuyerProfileIsPartialOrMissing() {
        Map<String, Object> partialProfile = new LinkedHashMap<>();
        partialProfile.put("state", "Telangana");
        partialProfile.put("district", "  ");
        stubStartAgreementContext(100L, 1L, 2L, List.of(partialProfile));

        trading.startAgreement(100L, auth);

        verify(jdbc).queryForObject(
            argThat(sql -> sql.startsWith("insert into agreements(")),
            eq(Long.class),
            eq(100L),
            eq(55L),
            eq(1L),
            eq(2L),
            eq(new BigDecimal("50.000")),
            eq(new BigDecimal("32.00")),
            eq("KG"),
            any(LocalDate.class),
            eq("Farm pickup"),
            isNull(),
            isNull()
        );

        reset(jdbc);
        stubStartAgreementContext(100L, 1L, 2L, List.of());

        trading.startAgreement(100L, auth);

        verify(jdbc).queryForObject(
            argThat(sql -> sql.startsWith("insert into agreements(")),
            eq(Long.class),
            eq(100L),
            eq(55L),
            eq(1L),
            eq(2L),
            eq(new BigDecimal("50.000")),
            eq(new BigDecimal("32.00")),
            eq("KG"),
            any(LocalDate.class),
            eq("Farm pickup"),
            isNull(),
            isNull()
        );
    }

    @Test
    void ordersEndpointsSelectPickupFieldsForTransportPrefill() {
        when(jdbc.queryForObject(eq("select id from users where email=?"), eq(Long.class), eq("actor@example.test")))
            .thenReturn(1L);
        when(jdbc.queryForList(anyString(), eq(1L), eq(1L))).thenReturn(List.of(Map.of("id", 9L)));

        trading.orders(auth);

        ArgumentCaptor<String> listSql = ArgumentCaptor.forClass(String.class);
        verify(jdbc).queryForList(listSql.capture(), eq(1L), eq(1L));
        String sql = listSql.getValue();
        assertTrue(sql.contains("l.pickup_address \"pickupAddress\""));
        assertTrue(sql.contains("l.pickup_state \"pickupState\""));
        assertTrue(sql.contains("l.pickup_district \"pickupDistrict\""));
        assertTrue(sql.contains("l.pickup_latitude \"pickupLatitude\""));
        assertTrue(sql.contains("l.pickup_longitude \"pickupLongitude\""));
        assertTrue(sql.contains("o.destination_state \"destinationState\""));
        assertTrue(sql.contains("o.destination_district \"destinationDistrict\""));

        reset(jdbc);
        when(jdbc.queryForObject(eq("select id from users where email=?"), eq(Long.class), eq("actor@example.test")))
            .thenReturn(1L);
        Map<String, Object> detailRow = new LinkedHashMap<>();
        detailRow.put("id", 9L);
        detailRow.put("sellerId", 1L);
        detailRow.put("buyerId", 2L);
        detailRow.put("pickupAddress", "Plot 4, Eluru");
        detailRow.put("pickupState", "Andhra Pradesh");
        detailRow.put("pickupDistrict", "Eluru");
        detailRow.put("pickupLatitude", new BigDecimal("16.710000"));
        detailRow.put("pickupLongitude", new BigDecimal("81.100000"));
        detailRow.put("destinationState", "Telangana");
        detailRow.put("destinationDistrict", "Hyderabad");
        when(jdbc.query(contains("from orders o join produce_listings l"), ArgumentMatchers.<RowMapper<Map<String, Object>>>any(), eq(9L)))
            .thenReturn(List.of(detailRow));
        when(jdbc.queryForList(contains("from order_status_history"), eq(9L))).thenReturn(List.of());
        when(jdbc.queryForMap(eq("select full_name \"fullName\",phone from users where id=?"), anyLong()))
            .thenReturn(Map.of("fullName", "Party", "phone", "9999999999"));

        Map<String, Object> detail = trading.getOrder(9L, auth);
        assertEquals("Plot 4, Eluru", detail.get("pickupAddress"));
        assertEquals("Andhra Pradesh", detail.get("pickupState"));
        assertEquals("Eluru", detail.get("pickupDistrict"));
        assertEquals(new BigDecimal("16.710000"), detail.get("pickupLatitude"));
        assertEquals(new BigDecimal("81.100000"), detail.get("pickupLongitude"));
        assertEquals("Telangana", detail.get("destinationState"));
        assertEquals("Hyderabad", detail.get("destinationDistrict"));

        ArgumentCaptor<String> detailSql = ArgumentCaptor.forClass(String.class);
        verify(jdbc).query(detailSql.capture(), ArgumentMatchers.<RowMapper<Map<String, Object>>>any(), eq(9L));
        String dSql = detailSql.getValue();
        assertTrue(dSql.contains("l.pickup_address \"pickupAddress\""));
        assertTrue(dSql.contains("l.pickup_state \"pickupState\""));
        assertTrue(dSql.contains("l.pickup_district \"pickupDistrict\""));
        assertTrue(dSql.contains("l.pickup_latitude \"pickupLatitude\""));
        assertTrue(dSql.contains("l.pickup_longitude \"pickupLongitude\""));
    }

    @Test
    @SuppressWarnings("unchecked")
    void transporterSearchComputesAndOrdersByServesDestination() throws Exception {
        when(jdbc.queryForObject(eq("select id from users where email=?"), eq(Long.class), eq("actor@example.test")))
            .thenReturn(1L);
        Map<String, Object> orderRow = new LinkedHashMap<>();
        orderRow.put("id", 501L);
        orderRow.put("seller_id", 1L);
        orderRow.put("buyer_id", 2L);
        orderRow.put("quantity", new BigDecimal("2.000"));
        orderRow.put("unit", "QUINTAL");
        orderRow.put("status", "CONFIRMED");
        orderRow.put("pickup_state", "Andhra Pradesh");
        orderRow.put("pickup_district", "Eluru");
        orderRow.put("destination_state", " Telangana ");
        orderRow.put("destination_district", " Hyderabad ");
        when(jdbc.queryForMap(contains("from orders o join produce_listings l"), eq(501L))).thenReturn(orderRow);

        ResultSet rsTrue = mockResultSetRow(11L, "Both Areas Carrier", true);
        ResultSet rsFalse = mockResultSetRow(12L, "Pickup Only Carrier", false);

        when(jdbc.query(anyString(), any(RowMapper.class), any(), any(), any(), any(), any(), any()))
            .thenAnswer(invocation -> {
                RowMapper<Map<String, Object>> mapper = invocation.getArgument(1);
                return List.of(mapper.mapRow(rsTrue, 0), mapper.mapRow(rsFalse, 1));
            });

        List<Map<String, Object>> results = transport.search(501L, auth);

        assertEquals(2, results.size());
        assertEquals(Boolean.TRUE, results.get(0).get("servesDestination"));
        assertEquals(Boolean.FALSE, results.get(1).get("servesDestination"));

        ArgumentCaptor<String> sqlCaptor = ArgumentCaptor.forClass(String.class);
        verify(jdbc).query(
            sqlCaptor.capture(),
            any(RowMapper.class),
            eq(true),
            eq("Telangana"),
            eq("Hyderabad"),
            eq("Andhra Pradesh"),
            eq("Eluru"),
            eq(new BigDecimal("200.000"))
        );
        String sql = sqlCaptor.getValue();
        assertTrue(sql.contains("lower(a.state)=lower(?) and lower(a.district)=lower(?)"));
        assertTrue(sql.contains("lower(d.state)=lower(cast(? as varchar)) and lower(d.district)=lower(cast(? as varchar))"));
        assertTrue(sql.contains("order by \"servesDestination\" desc,v.capacity_kg asc,p.user_id asc,v.id asc"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void transporterSearchSetsHasDestinationFalseWhenOrderDestinationMissing() throws Exception {
        when(jdbc.queryForObject(eq("select id from users where email=?"), eq(Long.class), eq("actor@example.test")))
            .thenReturn(1L);
        Map<String, Object> orderRow = new LinkedHashMap<>();
        orderRow.put("id", 502L);
        orderRow.put("seller_id", 1L);
        orderRow.put("buyer_id", 2L);
        orderRow.put("quantity", new BigDecimal("50.000"));
        orderRow.put("unit", "KG");
        orderRow.put("status", "TRANSPORT_PENDING");
        orderRow.put("pickup_state", "Andhra Pradesh");
        orderRow.put("pickup_district", "Eluru");
        orderRow.put("destination_state", null);
        orderRow.put("destination_district", null);
        when(jdbc.queryForMap(contains("from orders o join produce_listings l"), eq(502L))).thenReturn(orderRow);

        ResultSet rsFalse = mockResultSetRow(12L, "Pickup Only Carrier", false);
        when(jdbc.query(anyString(), any(RowMapper.class), any(), any(), any(), any(), any(), any()))
            .thenAnswer(invocation -> {
                RowMapper<Map<String, Object>> mapper = invocation.getArgument(1);
                return List.of(mapper.mapRow(rsFalse, 0));
            });

        List<Map<String, Object>> results = transport.search(502L, auth);

        assertEquals(1, results.size());
        assertEquals(Boolean.FALSE, results.getFirst().get("servesDestination"));
        verify(jdbc).query(
            anyString(),
            any(RowMapper.class),
            eq(false),
            isNull(),
            isNull(),
            eq("Andhra Pradesh"),
            eq("Eluru"),
            eq(new BigDecimal("50.000"))
        );
    }

    private void stubEditAgreementContext(
        long agreementId,
        long sellerId,
        long buyerId,
        String destState,
        String destDistrict
    ) {
        when(jdbc.queryForObject(eq("select id from users where email=?"), eq(Long.class), eq("actor@example.test")))
            .thenReturn(buyerId);
        Map<String, Object> agreementRow = new LinkedHashMap<>();
        agreementRow.put("id", agreementId);
        agreementRow.put("offerId", 100L);
        agreementRow.put("listingId", 55L);
        agreementRow.put("sellerId", sellerId);
        agreementRow.put("buyerId", buyerId);
        agreementRow.put("status", "AWAITING_CONFIRMATION");
        agreementRow.put("negotiatedQuantity", new BigDecimal("60.000"));
        agreementRow.put("negotiatedUnitPrice", new BigDecimal("35.00"));
        agreementRow.put("unit", "KG");
        agreementRow.put("deliveryDate", LocalDate.now().plusDays(1));
        agreementRow.put("deliveryAddress", "Buyer Yard");
        agreementRow.put("destinationState", destState);
        agreementRow.put("destinationDistrict", destDistrict);
        agreementRow.put("agreementVersion", 1);

        when(jdbc.query(contains("from agreements where id=? for update"), ArgumentMatchers.<RowMapper<Map<String, Object>>>any(), eq(agreementId)))
            .thenReturn(List.of(agreementRow));
        when(jdbc.query(contains("from agreements a join produce_listings l"), ArgumentMatchers.<RowMapper<Map<String, Object>>>any(), eq(agreementId)))
            .thenReturn(List.of(agreementRow));

        Map<String, Object> reservation = new LinkedHashMap<>();
        reservation.put("id", 300L);
        reservation.put("status", "ACTIVE");
        reservation.put("expiresAt", Timestamp.from(Instant.now().plusSeconds(3600)));
        reservation.put("quantity", new BigDecimal("60.000"));
        when(jdbc.query(contains("from inventory_reservations r join agreements a"), ArgumentMatchers.<RowMapper<Map<String, Object>>>any(), eq(agreementId)))
            .thenReturn(List.of(reservation));

        when(jdbc.queryForObject(eq("select min_purchase_quantity from produce_listings where id=?"), eq(BigDecimal.class), eq(55L)))
            .thenReturn(new BigDecimal("10.000"));
        when(jdbc.queryForMap(eq("select full_name \"fullName\",phone from users where id=?"), anyLong()))
            .thenReturn(Map.of("fullName", "Party", "phone", "9999999999"));
        when(jdbc.queryForList(contains("from agreement_confirmations"), eq(agreementId)))
            .thenReturn(List.of());
    }

    private void stubStartAgreementContext(
        long offerId,
        long sellerId,
        long buyerId,
        List<Map<String, Object>> buyerProfileRows
    ) {
        when(jdbc.queryForObject(eq("select id from users where email=?"), eq(Long.class), eq("actor@example.test")))
            .thenReturn(buyerId);
        Map<String, Object> offerRow = new LinkedHashMap<>();
        offerRow.put("id", offerId);
        offerRow.put("listingId", 55L);
        offerRow.put("buyerId", buyerId);
        offerRow.put("offeredPrice", new BigDecimal("32.00"));
        offerRow.put("requiredDeliveryDate", Date.valueOf(LocalDate.now().plusDays(3)));
        when(jdbc.query(contains("from offers where id=? for update"), ArgumentMatchers.<RowMapper<Map<String, Object>>>any(), eq(offerId)))
            .thenReturn(List.of(offerRow));
        when(jdbc.queryForObject(eq("select seller_id from produce_listings where id=?"), eq(Long.class), eq(55L)))
            .thenReturn(sellerId);

        Object[] reservationRow = new Object[] {
            300L,
            new BigDecimal("50.000"),
            "NOT_REQUIRED",
            "ACTIVE",
            OffsetDateTime.now().plusHours(12),
            "KG",
            "Farm pickup",
            new BigDecimal("10.000")
        };
        when(jdbc.query(contains("from inventory_reservations r join produce_listings l"), ArgumentMatchers.<RowMapper<Object[]>>any(), eq(offerId)))
            .thenReturn(Collections.singletonList(reservationRow));
        when(jdbc.query(eq("select id from agreements where offer_id=?"), ArgumentMatchers.<RowMapper<Long>>any(), eq(offerId)))
            .thenReturn(List.of());
        when(jdbc.queryForList(eq("select address_line,state,district from user_profiles where user_id=?"), eq(buyerId)))
            .thenReturn(buyerProfileRows);
        when(jdbc.queryForObject(
            argThat(sql -> sql != null && sql.startsWith("insert into agreements(")),
            eq(Long.class),
            any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any()
        )).thenReturn(77L);

        Map<String, Object> createdAgreement = new LinkedHashMap<>();
        createdAgreement.put("id", 77L);
        createdAgreement.put("sellerId", sellerId);
        createdAgreement.put("buyerId", buyerId);
        when(jdbc.query(contains("from agreements a join produce_listings l"), ArgumentMatchers.<RowMapper<Map<String, Object>>>any(), eq(77L)))
            .thenReturn(List.of(createdAgreement));
        when(jdbc.queryForMap(eq("select full_name \"fullName\",phone from users where id=?"), anyLong()))
            .thenReturn(Map.of("fullName", "Party", "phone", "9999999999"));
        when(jdbc.queryForList(contains("from agreement_confirmations"), eq(77L)))
            .thenReturn(List.of());
    }

    private ResultSet mockResultSetRow(long transporterId, String name, boolean servesDestination) throws Exception {
        ResultSet rs = mock(ResultSet.class);
        ResultSetMetaData md = mock(ResultSetMetaData.class);
        when(rs.getMetaData()).thenReturn(md);
        when(rs.getLong(1)).thenReturn(transporterId);
        when(rs.getString(2)).thenReturn(name);
        when(rs.getString(3)).thenReturn("9000000001");
        when(rs.getString(4)).thenReturn("Andhra Pradesh");
        when(rs.getString(5)).thenReturn("Eluru");
        when(rs.getLong(6)).thenReturn(transporterId + 100);
        when(rs.getString(7)).thenReturn("TRUCK");
        when(rs.getString(8)).thenReturn("AP01AB1234");
        when(rs.getBigDecimal(9)).thenReturn(new BigDecimal("5.000"));
        when(rs.getString(10)).thenReturn("TONNE");
        when(rs.getBigDecimal(11)).thenReturn(new BigDecimal("5000.000"));
        when(rs.getString(12)).thenReturn("Covered truck");
        when(rs.getBoolean(13)).thenReturn(servesDestination);
        return rs;
    }
}
