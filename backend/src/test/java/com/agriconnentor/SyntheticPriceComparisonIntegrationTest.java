package com.agriconnentor;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest @AutoConfigureMockMvc @ActiveProfiles("test") @Transactional
class SyntheticPriceComparisonIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;

    @Test void sellerGetsComparableExplicitlySyntheticMarketReference() throws Exception {
        String email="comparison."+UUID.randomUUID()+"@example.test";
        String district="Compare-"+UUID.randomUUID().toString().substring(0,8);
        long seller=jdbc.queryForObject("insert into users(email,password_hash,full_name) values (?,'test-only-hash','Comparison Test') returning id",Long.class,email);
        jdbc.update("insert into user_profiles(user_id) values (?)",seller);
        jdbc.update("insert into user_roles(user_id,role) values (?,'SELLER')",seller);
        long tomato=jdbc.queryForObject("select id from commodities where name='Tomato'",Long.class);
        long listing=jdbc.queryForObject("insert into produce_listings(seller_id,commodity_id,title,variety,grade,total_quantity,available_quantity,unit,min_purchase_quantity,asking_price,harvest_date,available_from,sale_by_date,pickup_address,pickup_state,pickup_district,status) values (?,?,?,'Hybrid','A',100,100,'KG',10,24,?,?,?,'Demo pickup',?,?,'PUBLISHED') returning id",Long.class,seller,tomato,"comparison "+UUID.randomUUID(),LocalDate.now().minusDays(1),LocalDate.now(),LocalDate.now().plusDays(5),"Andhra Pradesh",district);
        long source=jdbc.queryForObject("select id from market_data_sources where code='SYNTHETIC_DEMO'",Long.class);
        long importId=jdbc.queryForObject("insert into market_data_imports(source_id,status,rows_fetched,rows_accepted) values (?,'COMPLETED',1,1) returning id",Long.class,source);
        jdbc.update("insert into market_price_records(import_id,source_id,commodity_id,state,district,market,variety,grade,min_price_original,max_price_original,modal_price_original,original_unit,normalized_unit,normalization_factor,min_price_normalized,max_price_normalized,modal_price_normalized,observation_date) values (?,?,?,?,?,?,?, ?,2400,3600,3000,'QUINTAL','KG',0.010000,24,36,30,?)",importId,source,tomato,"Andhra Pradesh",district,district,"Hybrid","A",LocalDate.now().minusDays(1));

        var result=mvc.perform(get("/api/v1/market-prices/comparison").param("listingId",Long.toString(listing)).with(user(email).roles("SELLER"))).andReturn();
        Throwable failure=result.getResolvedException();
        while(failure!=null&&failure.getCause()!=null) failure=failure.getCause();
        org.junit.jupiter.api.Assertions.assertEquals(200,result.getResponse().getStatus(),failure==null?result.getResponse().getContentAsString():failure.getMessage());
        org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.comparable").value(true).match(result);
        org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.reference.source.synthetic").value(true).match(result);
        org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.reference.source.code").value("SYNTHETIC_DEMO").match(result);
    }
}
