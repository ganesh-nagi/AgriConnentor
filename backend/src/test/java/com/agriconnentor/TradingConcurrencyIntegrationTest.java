package com.agriconnentor;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.time.LocalDate;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.UserRequestPostProcessor;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional(propagation=Propagation.NOT_SUPPORTED)
class TradingConcurrencyIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    private String seller,buyerOne,buyerTwo;
    private long sellerId,listingId;

    @BeforeEach
    void setUp() {
        String suffix=UUID.randomUUID().toString().replace("-","");
        seller="concurrency.seller."+suffix+"@example.test";
        buyerOne="concurrency.buyer1."+suffix+"@example.test";
        buyerTwo="concurrency.buyer2."+suffix+"@example.test";
        sellerId=account(seller,"SELLER");long one=account(buyerOne,"BUYER");long two=account(buyerTwo,"BUYER");
        long tomato=jdbc.queryForObject("select id from commodities where name='Tomato'",Long.class);
        listingId=jdbc.queryForObject("insert into produce_listings(seller_id,commodity_id,title,variety,grade,total_quantity,available_quantity,unit,min_purchase_quantity,asking_price,harvest_date,available_from,sale_by_date,pickup_address,pickup_state,pickup_district,pickup_latitude,pickup_longitude,status) values (?,?,?,'Hybrid','A',100,100,'KG',10,30,?,?,?,'Farm pickup','Andhra Pradesh','Eluru',16.71,81.1,'PUBLISHED') returning id",
            Long.class,sellerId,tomato,"Concurrent reservation "+suffix,LocalDate.now().minusDays(1),LocalDate.now(),LocalDate.now().plusDays(4));
        submitOffer(buyerOne);submitOffer(buyerTwo);
    }

    @AfterEach
    void cleanup() {
        if(seller!=null&&buyerOne!=null&&buyerTwo!=null){
            jdbc.update("delete from notifications where user_id in (select id from users where email in (?,?,?))",seller,buyerOne,buyerTwo);
            jdbc.update("delete from audit_events where actor_user_id in (select id from users where email in (?,?,?))",seller,buyerOne,buyerTwo);
        }
        if(listingId!=0){jdbc.update("delete from inventory_reservations where listing_id=?",listingId);jdbc.update("delete from offers where listing_id=?",listingId);jdbc.update("delete from produce_listings where id=?",listingId);}
        cleanupUser(seller);cleanupUser(buyerOne);cleanupUser(buyerTwo);
    }

    @Test
    void concurrentShortlistsCannotReserveMoreThanAvailableInventory() throws Exception {
        long first=offerId(buyerOne),second=offerId(buyerTwo);
        CountDownLatch start=new CountDownLatch(1);
        try(var executor=Executors.newFixedThreadPool(2)){
            var one=executor.submit(()->shortlist(first,start));var two=executor.submit(()->shortlist(second,start));
            start.countDown();
            int firstStatus=one.get(15,TimeUnit.SECONDS),secondStatus=two.get(15,TimeUnit.SECONDS);
            assertTrue((firstStatus==200&&secondStatus==409)||(firstStatus==409&&secondStatus==200),"exactly one 70 kg reservation should win");
        }
        assertEquals(30,jdbc.queryForObject("select available_quantity from produce_listings where id=?",java.math.BigDecimal.class,listingId).intValue());
        assertEquals(70,jdbc.queryForObject("select reserved_quantity from produce_listings where id=?",java.math.BigDecimal.class,listingId).intValue());
        assertEquals(100,jdbc.queryForObject("select total_quantity from produce_listings where id=?",java.math.BigDecimal.class,listingId).intValue());
        assertEquals(1,jdbc.queryForObject("select count(*) from inventory_reservations where listing_id=? and status='ACTIVE'",Integer.class,listingId));
    }

    private int shortlist(long id,CountDownLatch start){
        try{if(!start.await(5,TimeUnit.SECONDS))throw new IllegalStateException("Concurrency start timed out");
            MvcResult result=mvc.perform(post("/api/v1/offers/{id}/shortlist",id).with(user(seller).roles("SELLER")).with(csrf())
                .contentType("application/json").content("{\"requestedQuantity\":70}" )).andReturn();
            return result.getResponse().getStatus();
        }catch(Exception ex){throw new IllegalStateException("Concurrent shortlist request failed",ex);}
    }
    private void submitOffer(String buyer){try{mvc.perform(post("/api/v1/listings/{id}/offers",listingId).with(user(buyer).roles("BUYER")).with(csrf())
        .contentType("application/json").content("{\"requestedQuantity\":70,\"offeredPrice\":31}" )).andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.status().isCreated());}catch(Exception ex){throw new IllegalStateException("Could not create concurrency fixture",ex);}}
    private long offerId(String buyer){return jdbc.queryForObject("select id from offers where listing_id=? and buyer_id=(select id from users where email=?)",Long.class,listingId,buyer);}
    private long account(String email,String role){long id=jdbc.queryForObject("insert into users(email,password_hash,full_name) values (?,'test-only-hash','Concurrency Test') returning id",Long.class,email);jdbc.update("insert into user_profiles(user_id) values (?)",id);jdbc.update("insert into user_roles(user_id,role) values (?,?)",id,role);return id;}
    private void cleanupUser(String email){if(email==null)return;jdbc.update("delete from notifications where user_id=(select id from users where email=?)",email);jdbc.update("delete from audit_events where actor_user_id=(select id from users where email=?)",email);jdbc.update("delete from user_roles where user_id=(select id from users where email=?)",email);jdbc.update("delete from user_profiles where user_id=(select id from users where email=?)",email);jdbc.update("delete from users where email=?",email);}
}
