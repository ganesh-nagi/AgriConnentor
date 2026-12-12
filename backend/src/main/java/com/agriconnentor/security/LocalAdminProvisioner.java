package com.agriconnentor.security;

import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;

@Configuration
@Profile("local")
public class LocalAdminProvisioner {
    @Bean ApplicationRunner provisionLocalAdmin(JdbcTemplate jdbc,PasswordEncoder encoder){
        return args->{
            if(!"true".equalsIgnoreCase(System.getenv("AGRI_ADMIN_PROVISION")))return;
            String email=System.getenv("AGRI_ADMIN_EMAIL"),password=System.getenv("AGRI_ADMIN_PASSWORD");
            if(email==null||!email.matches("(?i)^[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}$")||password==null||password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length<10||password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>72)
                throw new IllegalStateException("Local administrator provisioning requires a valid email and a 10–72 byte password");
            create(jdbc,encoder,email.trim().toLowerCase(java.util.Locale.ROOT),password);
        };
    }
    @Transactional
    public void create(JdbcTemplate jdbc,PasswordEncoder encoder,String email,String password){
        var existing=jdbc.query("select id from users where email=?",(rs,n)->rs.getLong(1),email);
        if(existing.isEmpty()){
            Long id=jdbc.queryForObject("insert into users(email,password_hash,full_name) values (?,?,?) returning id",Long.class,email,encoder.encode(password),"AgriConnentor Administrator");
            jdbc.update("insert into user_roles(user_id,role) values (?,'ADMIN')",id);
            jdbc.update("insert into user_profiles(user_id) values (?)",id);
        }else{
            int admins=jdbc.queryForObject("select count(*) from user_roles where user_id=? and role='ADMIN'",Integer.class,existing.getFirst());
            if(admins==0)throw new IllegalStateException("The specified local account already exists and is not an administrator");
        }
    }
}
