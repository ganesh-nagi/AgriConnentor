package com.agriconnentor.security;

import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.boot.SpringApplication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.transaction.annotation.Transactional;

@Configuration
@Profile("demo")
@ConditionalOnProperty(name="agriconnentor.demo-seed.enabled",havingValue="true")
public class DemoAccountSeeder {
    @Bean ApplicationRunner seedDemoAccounts(JdbcTemplate jdbc,PasswordEncoder encoder,
          org.springframework.core.env.Environment environment,PlatformTransactionManager transactionManager,
          ConfigurableApplicationContext context){
        return args->{
            String password=environment.getProperty("AGRI_DEMO_PASSWORD");
            if(password==null||password.isBlank()||password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>72)
                throw new IllegalStateException("AGRI_DEMO_PASSWORD must be provided locally and be at most 72 UTF-8 bytes");
            boolean rotate=environment.getProperty("AGRICONNENTOR_DEMO_PASSWORD_ROTATE",Boolean.class,false);
            boolean seedOnly=environment.getProperty("AGRICONNENTOR_DEMO_SEED_ONLY",Boolean.class,false);
            new TransactionTemplate(transactionManager).executeWithoutResult(status->{
                seed(jdbc,encoder,password);
                seedDemoProfiles(jdbc);
                seedScenario(jdbc);
                if(rotate) rotateDemoPasswords(jdbc,encoder,password);
            });
            if(rotate||seedOnly)System.exit(SpringApplication.exit(context,()->0));
        };
    }
    @Transactional
    void seed(JdbcTemplate jdbc,PasswordEncoder encoder,String password){
        String[] kinds={"seller","buyer","both","transporter"};
        for(String kind:kinds)for(int n=1;n<=10;n++){
            String email=kind+String.format("%02d",n)+"@demo.agriconnentor.local";
            if(jdbc.queryForObject("select count(*) from users where email=?",Integer.class,email)>0)continue;
            Long id=jdbc.queryForObject("insert into users(email,password_hash,full_name) values (?,?,?) returning id",Long.class,email,encoder.encode(password),demoName(kind,n));
            jdbc.update("insert into user_profiles(user_id,state,district) values (?,'Andhra Pradesh',?)",id,n<=5?demoDistrict(kind,n):"Andhra Pradesh");
            if(kind.equals("seller")||kind.equals("both")){jdbc.update("insert into user_roles(user_id,role) values (?,'SELLER')",id);}
            if(kind.equals("buyer")||kind.equals("both")){jdbc.update("insert into user_roles(user_id,role) values (?,'BUYER')",id);}
            if(kind.equals("transporter")){jdbc.update("insert into user_roles(user_id,role) values (?,'TRANSPORTER')",id);jdbc.update("insert into transporter_profiles(user_id) values (?)",id);}
        }
    }
    private void seedDemoProfiles(JdbcTemplate jdbc){
        String[] kinds={"seller","buyer","both","transporter"};
        for(String kind:kinds)for(int n=1;n<=5;n++){
            String email=kind+String.format("%02d",n)+"@demo.agriconnentor.local";
            Long id=jdbc.query("select id from users where email=?",(rs,row)->rs.getLong(1),email).stream().findFirst().orElse(null);
            if(id==null)continue;
            jdbc.update("update users set full_name=?,updated_at=now() where id=? and full_name=?",demoName(kind,n),id,genericName(kind,n));
            jdbc.update("insert into user_profiles(user_id,state,district) values (?,'Andhra Pradesh',?) on conflict(user_id) do nothing",id,"Demo District");
            String district=demoDistrict(kind,n);
            String business=demoName(kind,n)+" demo "+(kind.equals("buyer")?"produce supply":kind.equals("transporter")?"farm transport":"farm");
            String description="Synthetic demonstration profile based in Andhra Pradesh. No real contact details.";
            jdbc.update("""
                update user_profiles set state=coalesce(nullif(trim(state),''),'Andhra Pradesh'),
                    district=case when district is null or district='Demo District' then ? else district end,
                    address_line=coalesce(nullif(trim(address_line),''),'Fictional demonstration area, '||?),
                    business_name=coalesce(nullif(trim(business_name),''),?),
                    business_description=coalesce(nullif(trim(business_description),''),?),updated_at=now()
                where user_id=?
                """,district,district,business,description,id);
            if(kind.equals("transporter")){
                jdbc.update("insert into transporter_profiles(user_id) values (?) on conflict(user_id) do nothing",id);
                jdbc.update("update transporter_profiles set company_name=coalesce(nullif(trim(company_name),''),?),handling_capabilities=coalesce(nullif(trim(handling_capabilities),''),?),updated_at=now() where user_id=?",
                    business,"Synthetic demo cargo handling: produce crates and covered loads.",id);
                jdbc.update("insert into transporter_operating_areas(transporter_user_id,state,district) values (?,'Andhra Pradesh',?) on conflict do nothing",id,district);
                jdbc.update("insert into transporter_operating_areas(transporter_user_id,state,district) values (?,'Andhra Pradesh',?) on conflict do nothing",id,neighborDistrict(n));
                // Add fictional regional coverage without updating or deleting any saved service areas.
                for(String[] area:demoServiceAreas(n))jdbc.update("insert into transporter_operating_areas(transporter_user_id,state,district) values (?,?,?) on conflict do nothing",id,area[0],area[1]);
                if(jdbc.queryForObject("select count(*) from vehicles where transporter_user_id=?",Integer.class,id)==0){
                    String vehicleType=switch(n){case 1,4->"MINI_TRUCK";case 2,5->"TRUCK";default->"VAN";};
                    String registration=String.format(java.util.Locale.ROOT,"AP 99 DMX %04d",9100+n);
                    jdbc.update("insert into vehicles(transporter_user_id,vehicle_type,registration_number,capacity_quantity,capacity_unit,details) values (?,?,?, ?, 'TONNE',?)",
                        id,vehicleType,registration,10+n,"Fictional demo vehicle; registration and capacity are illustrative.");
                }
            }
            if(kind.equals("buyer")||kind.equals("both")){
                String[] preferences=switch(n){case 1->new String[]{"Tomato","Onion","Rice"};case 2->new String[]{"Chilli","Maize","Tomato"};case 3->new String[]{"Rice","Mango","Onion"};case 4->new String[]{"Tomato","Mango","Maize"};default->new String[]{"Rice","Chilli","Tomato"};};
                if(jdbc.queryForObject("select count(*) from buyer_crop_preferences where user_id=?",Integer.class,id)==0)
                    for(String crop:preferences)jdbc.update("insert into buyer_crop_preferences(user_id,commodity_id) select ?,id from commodities where name=? on conflict(user_id,commodity_id) do nothing",id,crop);
            }
        }
    }
    private String demoName(String kind,int n){
        if(n<=5){String[][] names={{"Ramesh","Venkatesh","Ravi Kumar","Lakshmi","Srinivas"},{"Suresh","Prasad","Kiran","Anitha","Naveen"},{"Mahesh","Raju","Krishna","Padma","Sathish"},{"Raghu","Naresh","Samba Rao","Murali","Ashok"}};int index=switch(kind){case "seller"->0;case "buyer"->1;case "both"->2;default->3;};return names[index][n-1];}
        return genericName(kind,n);
    }
    private String genericName(String kind,int n){return Character.toUpperCase(kind.charAt(0))+kind.substring(1)+" Demo "+String.format(java.util.Locale.ROOT,"%02d",n);}
    private String demoDistrict(String kind,int n){String[][] districts={{"Eluru","Guntur","NTR","Prakasam","West Godavari"},{"Krishna","Guntur","Chittoor","Anantapur","Eluru"},{"NTR","Prakasam","Guntur","West Godavari","Krishna"},{"Eluru","Guntur","NTR","Prakasam","West Godavari"}};int index=switch(kind){case "seller"->0;case "buyer"->1;case "both"->2;default->3;};return districts[index][n-1];}
    private String neighborDistrict(int n){return switch(n){case 1->"West Godavari";case 2->"Palnadu";case 3->"Krishna";case 4->"NTR";default->"Eluru";};}
    private String[][] demoServiceAreas(int n){return switch(n){
        case 1->new String[][]{{"Andhra Pradesh","Eluru"},{"Andhra Pradesh","West Godavari"},{"Andhra Pradesh","NTR"},{"Telangana","Hyderabad"}};
        case 2->new String[][]{{"Andhra Pradesh","Guntur"},{"Andhra Pradesh","Palnadu"},{"Andhra Pradesh","Krishna"},{"Telangana","Warangal"}};
        case 3->new String[][]{{"Andhra Pradesh","NTR"},{"Andhra Pradesh","Krishna"},{"Andhra Pradesh","East Godavari"},{"Telangana","Khammam"}};
        case 4->new String[][]{{"Andhra Pradesh","Visakhapatnam"},{"Andhra Pradesh","East Godavari"},{"Andhra Pradesh","Prakasam"},{"Telangana","Hyderabad"},{"Telangana","Warangal"}};
        default->new String[][]{{"Andhra Pradesh","Eluru"},{"Andhra Pradesh","Guntur"},{"Andhra Pradesh","West Godavari"},{"Andhra Pradesh","East Godavari"},{"Telangana","Warangal"},{"Telangana","Khammam"}};
    };}
    private void seedScenario(JdbcTemplate jdbc){
        Long seller=jdbc.queryForObject("select id from users where email='seller01@demo.agriconnentor.local'",Long.class);
        Long tomato=jdbc.queryForObject("select id from commodities where name='Tomato'",Long.class);
        Long source=jdbc.queryForObject("select id from market_data_sources where code='SYNTHETIC_DEMO'",Long.class);
        java.time.LocalDate observed=java.time.LocalDate.now().minusDays(1);
        if(jdbc.queryForObject("select count(*) from market_price_records where source_id=? and commodity_id=? and state='Andhra Pradesh' and district='Eluru' and market='Eluru' and variety='Hybrid' and grade='A' and observation_date=? and superseded_at is null",Integer.class,source,tomato,observed)==0){
            Long importId=jdbc.queryForObject("insert into market_data_imports(source_id,status,rows_fetched,rows_accepted) values (?,'COMPLETED',1,1) returning id",Long.class,source);
            jdbc.update("insert into market_price_records(import_id,source_id,commodity_id,state,district,market,variety,grade,min_price_original,max_price_original,modal_price_original,original_unit,normalized_unit,normalization_factor,min_price_normalized,max_price_normalized,modal_price_normalized,observation_date) values (?,?,?,?,?,?,?,?,2400,3600,3000,'QUINTAL','KG',0.010000,24.00,36.00,30.00,?)",importId,source,tomato,"Andhra Pradesh","Eluru","Eluru","Hybrid","A",observed);
        }
        if(jdbc.queryForObject("select count(*) from produce_listings where seller_id=? and title='Fresh tomatoes from Eluru'",Integer.class,seller)==0){
            jdbc.update("insert into produce_listings(seller_id,commodity_id,title,variety,grade,quality_notes,total_quantity,available_quantity,unit,min_purchase_quantity,asking_price,harvest_date,available_from,sale_by_date,pickup_address,pickup_state,pickup_district,pickup_latitude,pickup_longitude,status) values (?,?,'Fresh tomatoes from Eluru','Hybrid','A','Synthetic demonstration listing. All figures are hypothetical.',1000,1000,'KG',50,24,?,?,?,'Eluru demo pickup point','Andhra Pradesh','Eluru',16.7100,81.1000,'PUBLISHED')",seller,tomato,observed,java.time.LocalDate.now(),java.time.LocalDate.now().plusDays(7));
        }
        seedShowcaseListings(jdbc,source);
    }
    private void seedShowcaseListings(JdbcTemplate jdbc,long source){
        String[][] fixtures={
            {"seller01","Tomato","DEMO FIXTURE 01 - Tomatoes from Eluru","Sundari","A","Eluru","Eluru","1200","28.00"},
            {"seller01","Onion","DEMO FIXTURE 02 - Onions from Guntur","N-53","A","Guntur","Guntur","2000","32.00"},
            {"seller02","Rice","DEMO FIXTURE 03 - Rice from Krishna","Sona Masuri","A","Krishna","Vijayawada","5000","38.00"},
            {"seller02","Chilli","DEMO FIXTURE 04 - Chillies from Guntur","Teja","A","Guntur","Guntur","800","115.00"},
            {"seller03","Maize","DEMO FIXTURE 05 - Maize from Guntur","DHM-117","A","Guntur","Guntur","3000","23.00"},
            {"seller03","Mango","DEMO FIXTURE 06 - Mangoes from Chittoor","Banginapalli","A","Chittoor","Chittoor","1500","65.00"},
            {"seller04","Tomato","DEMO FIXTURE 07 - Tomatoes from NTR","Local Red","A","NTR","Vijayawada","900","27.00"},
            {"seller04","Onion","DEMO FIXTURE 08 - Onions from Prakasam","Agrifound","B","Prakasam","Ongole","1800","29.00"},
            {"seller05","Rice","DEMO FIXTURE 09 - Rice from West Godavari","BPT-5204","A","West Godavari","Tanuku","4000","41.00"},
            {"seller05","Chilli","DEMO FIXTURE 10 - Chillies from Palnadu","Sannam","A","Palnadu","Narasaraopet","600","140.00"},
            {"seller01","Maize","DEMO FIXTURE 11 - Maize from Kurnool","Hybrid Gold","B","Kurnool","Kurnool","1000","22.00"},
            {"seller02","Banana","DEMO FIXTURE 12 - Bananas from East Godavari","Grand Naine","A","East Godavari","Rajahmundry","1500","34.00"}
        };
        java.time.LocalDate today=java.time.LocalDate.now(),observed=today.minusDays(1);
        int priceRows=0;Long importId=null;
        for(String[] fixture:fixtures){
            Long seller=jdbc.query("select id from users where email=?",(rs,n)->rs.getLong(1),fixture[0]+"@demo.agriconnentor.local").stream().findFirst().orElse(null);
            Long commodity=jdbc.query("select id from commodities where name=?",(rs,n)->rs.getLong(1),fixture[1]).stream().findFirst().orElse(null);
            if(seller==null||commodity==null)continue;
            String title=fixture[2],district=fixture[5],market=fixture[6],variety=fixture[3],grade=fixture[4];
            if(jdbc.queryForObject("select count(*) from produce_listings where seller_id=? and title=?",Integer.class,seller,title)==0){
                java.math.BigDecimal quantity=new java.math.BigDecimal(fixture[7]),price=new java.math.BigDecimal(fixture[8]);
                jdbc.update("""
                    insert into produce_listings(seller_id,commodity_id,title,variety,grade,quality_notes,total_quantity,available_quantity,unit,min_purchase_quantity,asking_price,harvest_date,available_from,sale_by_date,pickup_address,pickup_state,pickup_district,status)
                    values (?,?,?,?,?,'Synthetic demonstration listing; figures and location are illustrative.',?,?, 'KG',50,?,?,?,?,?,'Andhra Pradesh',?,'PUBLISHED')
                    """,seller,commodity,title,variety,grade,quantity,quantity,price,today.minusDays(2),today,today.plusDays(7),"Fictional demo pickup point, "+district,district);
            }
            Integer priceExists=jdbc.queryForObject("select count(*) from market_price_records where source_id=? and commodity_id=? and state='Andhra Pradesh' and district=? and market=? and variety=? and grade=? and normalized_unit='KG' and observation_date=? and superseded_at is null",Integer.class,source,commodity,district,market,variety,grade,observed);
            if(priceExists!=null&&priceExists==0){
                if(importId==null)importId=jdbc.queryForObject("insert into market_data_imports(source_id,status) values (?,'RUNNING') returning id",Long.class,source);
                java.math.BigDecimal modal=new java.math.BigDecimal(fixture[8]).multiply(java.math.BigDecimal.valueOf(100)).setScale(2);
                java.math.BigDecimal min=modal.multiply(new java.math.BigDecimal("0.90")).setScale(2),max=modal.multiply(new java.math.BigDecimal("1.10")).setScale(2);
                jdbc.update("""
                    insert into market_price_records(import_id,source_id,commodity_id,state,district,market,variety,grade,min_price_original,max_price_original,modal_price_original,original_unit,normalized_unit,normalization_factor,min_price_normalized,max_price_normalized,modal_price_normalized,observation_date)
                    values (?,?,?,?,?,?,?,?,?,?,?,'QUINTAL','KG',0.010000,?,?,?,?)
                    """,importId,source,commodity,"Andhra Pradesh",district,market,variety,grade,min,max,modal,min.divide(java.math.BigDecimal.valueOf(100),2),max.divide(java.math.BigDecimal.valueOf(100),2),modal.divide(java.math.BigDecimal.valueOf(100),2),observed);
                priceRows++;
            }
            for(int daysAgo:new int[]{7,14,21,30,60}){
                java.time.LocalDate historyDate=today.minusDays(daysAgo);
                Integer historicalExists=jdbc.queryForObject("select count(*) from market_price_records where source_id=? and commodity_id=? and state='Andhra Pradesh' and district=? and market=? and variety=? and grade=? and normalized_unit='KG' and observation_date=? and superseded_at is null",Integer.class,source,commodity,district,market,variety,grade,historyDate);
                if(historicalExists!=null&&historicalExists==0){
                    if(importId==null)importId=jdbc.queryForObject("insert into market_data_imports(source_id,status) values (?,'RUNNING') returning id",Long.class,source);
                    int variation=((daysAgo/7)%5-2)*3;
                    java.math.BigDecimal modal=new java.math.BigDecimal(fixture[8]).multiply(java.math.BigDecimal.valueOf(100+variation)).setScale(2,java.math.RoundingMode.HALF_UP);
                    java.math.BigDecimal min=modal.multiply(new java.math.BigDecimal("0.90")).setScale(2,java.math.RoundingMode.HALF_UP),max=modal.multiply(new java.math.BigDecimal("1.10")).setScale(2,java.math.RoundingMode.HALF_UP);
                    jdbc.update("""
                        insert into market_price_records(import_id,source_id,commodity_id,state,district,market,variety,grade,min_price_original,max_price_original,modal_price_original,original_unit,normalized_unit,normalization_factor,min_price_normalized,max_price_normalized,modal_price_normalized,observation_date)
                        values (?,?,?,?,?,?,?,?,?,?,?,'QUINTAL','KG',0.010000,?,?,?,?)
                        """,importId,source,commodity,"Andhra Pradesh",district,market,variety,grade,min,max,modal,min.divide(java.math.BigDecimal.valueOf(100),2),max.divide(java.math.BigDecimal.valueOf(100),2),modal.divide(java.math.BigDecimal.valueOf(100),2),historyDate);
                    priceRows++;
                }
            }
        }
        if(importId!=null)jdbc.update("update market_data_imports set finished_at=now(),status='COMPLETED',rows_fetched=?,rows_accepted=? where id=?",priceRows,priceRows,importId);
    }
    private void rotateDemoPasswords(JdbcTemplate jdbc,PasswordEncoder encoder,String password){
        String hash=encoder.encode(password);
        String[] kinds={"seller","buyer","both","transporter"};
        int updated=0;
        for(String kind:kinds)for(int n=1;n<=10;n++){
            String email=kind+String.format("%02d",n)+"@demo.agriconnentor.local";
            updated+=jdbc.update("update users set password_hash=?,failed_login_count=0,locked_until=null,updated_at=now() where email=?",hash,email);
        }
        if(updated!=40)throw new IllegalStateException("Demo password rotation expected exactly 40 seeded accounts");
    }
}
