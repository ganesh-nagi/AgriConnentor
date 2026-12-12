package com.agriconnentor;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional(propagation=Propagation.NOT_SUPPORTED)
class FinanceIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    private String seller,buyer,outsider;
    private long sellerId,buyerId,outsiderId,listingId,agreementId,orderId,obligationId;

    @BeforeEach
    void setUp() throws Exception {
        String suffix=UUID.randomUUID().toString().replace("-","");
        seller="finance.seller."+suffix+"@test.local";
        buyer="finance.buyer."+suffix+"@test.local";
        outsider="finance.outsider."+suffix+"@test.local";
        sellerId=account(seller,"SELLER");buyerId=account(buyer,"BUYER");outsiderId=account(outsider,"BUYER");
        long tomato=jdbc.queryForObject("select id from commodities where name='Tomato'",Long.class);
        LocalDate date=LocalDate.now();
        listingId=jdbc.queryForObject("""
            insert into produce_listings(seller_id,commodity_id,title,variety,grade,total_quantity,available_quantity,unit,
                min_purchase_quantity,asking_price,harvest_date,available_from,sale_by_date,pickup_address,pickup_state,
                pickup_district,pickup_latitude,pickup_longitude,status)
            values (?,?,?,'Hybrid','A',100,100,'KG',10,30,?,?,?,'Farm pickup','Andhra Pradesh','Eluru',16.71,81.1,'PUBLISHED') returning id
            """,Long.class,sellerId,tomato,"Finance test "+suffix,date.minusDays(1),date,date.plusDays(7));
        long offer=jdbc.queryForObject("insert into offers(listing_id,buyer_id,requested_quantity,offered_price,expires_at,status) values (?,?,20,30,now()+interval '1 day','CONVERTED') returning id",Long.class,listingId,buyerId);
        agreementId=jdbc.queryForObject("insert into agreements(offer_id,listing_id,seller_id,buyer_id,status,negotiated_quantity,negotiated_unit_price,unit,delivery_date,delivery_address) values (?,?,?,?,'CONFIRMED',20,30,'KG',?,'Buyer destination') returning id",Long.class,offer,listingId,sellerId,buyerId,date.plusDays(2));
        orderId=jdbc.queryForObject("insert into orders(order_number,agreement_id,listing_id,seller_id,buyer_id,quantity,unit_price,total_amount,unit,delivery_date,delivery_address,status) values (?,?,?,?,?,20,30,600,'KG',?,'Buyer destination','CONFIRMED') returning id",Long.class,"F"+suffix.substring(0,20),agreementId,listingId,sellerId,buyerId,date.plusDays(2));
        jdbc.update("insert into order_status_history(order_id,to_status,changed_by_user_id,reason) values (?,'CONFIRMED',?,'Finance integration test')",orderId,sellerId);
        obligationId=jdbc.queryForObject("select id from payment_obligations where order_id=? and kind='PRODUCE'",Long.class,orderId);
    }

    @AfterEach
    void cleanUp() {
        if(orderId>0){
            jdbc.update("delete from notifications where user_id in (?,?,?)",sellerId,buyerId,outsiderId);
            jdbc.update("delete from audit_events where actor_user_id in (?,?,?)",sellerId,buyerId,outsiderId);
            jdbc.update("delete from payment_transactions where obligation_id in (select id from payment_obligations where order_id=?)",orderId);
            jdbc.update("delete from idempotency_keys where user_id in (?,?,?)",sellerId,buyerId,outsiderId);
            jdbc.update("delete from payment_obligations where order_id=?",orderId);
            jdbc.update("delete from order_status_history where order_id=?",orderId);
            jdbc.update("delete from orders where id=?",orderId);
            jdbc.update("delete from agreements where id=?",agreementId);
        }
        if(listingId>0){jdbc.update("delete from offers where listing_id=?",listingId);jdbc.update("delete from produce_listings where id=?",listingId);}
        for(long id:new long[]{sellerId,buyerId,outsiderId})if(id>0){jdbc.update("delete from user_roles where user_id=?",id);jdbc.update("delete from user_profiles where user_id=?",id);jdbc.update("delete from users where id=?",id);}
    }

    @Test
    void paymentIsPayerOnlyAcknowledgedIdempotentAndNotifiesParticipants() throws Exception {
        String key=UUID.randomUUID().toString();
        mvc.perform(get("/api/v1/finance/obligations").with(user(buyer).roles("BUYER")))
            .andExpect(status().isOk()).andExpect(jsonPath("$[0].kind").value("PRODUCE"))
            .andExpect(jsonPath("$[0].amount").value(600)).andExpect(jsonPath("$[0].canSimulate").value(true));
        mvc.perform(post("/api/v1/payment-obligations/{id}/simulate-payment",obligationId).with(user(seller).roles("SELLER")).with(csrf())
                .header("Idempotency-Key",UUID.randomUUID().toString()).contentType("application/json").content("{\"acknowledgeSimulation\":true}"))
            .andExpect(status().isNotFound());
        mvc.perform(post("/api/v1/payment-obligations/{id}/simulate-payment",obligationId).with(user(buyer).roles("BUYER")).with(csrf())
                .header("Idempotency-Key",key).contentType("application/json").content("{\"acknowledgeSimulation\":false}"))
            .andExpect(status().isBadRequest());
        MvcResult first=mvc.perform(post("/api/v1/payment-obligations/{id}/simulate-payment",obligationId).with(user(buyer).roles("BUYER")).with(csrf())
                .header("Idempotency-Key",key).contentType("application/json").content("{\"acknowledgeSimulation\":true}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("SIMULATED_PAID"))
            .andExpect(jsonPath("$.amount").value(600)).andExpect(jsonPath("$.simulated").value(true)).andReturn();
        String reference=jdbc.queryForObject("select reference from payment_transactions where obligation_id=?",String.class,obligationId);
        mvc.perform(post("/api/v1/payment-obligations/{id}/simulate-payment",obligationId).with(user(buyer).roles("BUYER")).with(csrf())
                .header("Idempotency-Key",key).contentType("application/json").content("{\"acknowledgeSimulation\":true}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.reference").value(reference));
        org.junit.jupiter.api.Assertions.assertEquals(1,jdbc.queryForObject("select count(*) from payment_transactions where obligation_id=?",Integer.class,obligationId));
        org.junit.jupiter.api.Assertions.assertEquals("SIMULATED_PAID",jdbc.queryForObject("select status from payment_obligations where id=?",String.class,obligationId));
        mvc.perform(get("/api/v1/orders/{id}/financial-summary",orderId).with(user(buyer).roles("BUYER")))
            .andExpect(status().isOk()).andExpect(jsonPath("$.buyerExpenditure").value(600))
            .andExpect(jsonPath("$.producePaymentStatus").value("SIMULATED_PAID"));
        mvc.perform(get("/api/v1/notifications").with(user(buyer).roles("BUYER")))
            .andExpect(status().isOk()).andExpect(jsonPath("$[*].href").value(org.hamcrest.Matchers.hasItem("/payments?transactionId="+jdbc.queryForObject("select id from payment_transactions where obligation_id=?",Long.class,obligationId))));
        mvc.perform(post("/api/v1/notifications/read-all").with(user(buyer).roles("BUYER")).with(csrf()))
            .andExpect(status().isOk());
        org.junit.jupiter.api.Assertions.assertTrue(jdbc.queryForObject("select read_at is not null from notifications where user_id=? order by id desc limit 1",Boolean.class,buyerId));
        org.junit.jupiter.api.Assertions.assertTrue(first.getResponse().getContentAsString().contains("DEMO / SIMULATED"));
    }

    private long account(String email,String role){
        long id=jdbc.queryForObject("insert into users(email,password_hash,full_name) values (?,'test-only-hash','Finance Test') returning id",Long.class,email);
        jdbc.update("insert into user_profiles(user_id) values (?)",id);jdbc.update("insert into user_roles(user_id,role) values (?,?)",id,role);return id;
    }
}
