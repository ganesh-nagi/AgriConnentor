package com.agriconnentor.security;

import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import jakarta.servlet.DispatcherType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.HttpSessionCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.security.web.csrf.DefaultCsrfToken;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.security.web.authentication.session.ChangeSessionIdAuthenticationStrategy;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;

@Configuration
@EnableMethodSecurity
public class SecurityConfiguration {
    @Bean
    UserDetailsService userDetailsService(JdbcTemplate jdbc) {
        return email -> {
            var users = jdbc.query("select id,email,password_hash,account_status from users where email = ?",
                    (rs, row) -> new Object[]{rs.getLong("id"), rs.getString("email"), rs.getString("password_hash"), rs.getString("account_status")},
                    email.toLowerCase());
            if (users.isEmpty()) throw new UsernameNotFoundException("Account not found");
            Object[] user = users.getFirst();
            if (!"ACTIVE".equals(user[3])) throw new UsernameNotFoundException("Account is unavailable");
            List<SimpleGrantedAuthority> authorities = jdbc.query("select role from user_roles where user_id = ?",
                    (rs, row) -> new SimpleGrantedAuthority("ROLE_" + rs.getString(1)), (Long) user[0]);
            return User.withUsername((String) user[1]).password((String) user[2]).authorities(authorities).build();
        };
    }

    @Bean PasswordEncoder passwordEncoder() { return new BCryptPasswordEncoder(12); }

    @Bean SecurityContextRepository securityContextRepository() { return new HttpSessionSecurityContextRepository(); }

    @Bean SessionAuthenticationStrategy sessionAuthenticationStrategy() {
        return new ChangeSessionIdAuthenticationStrategy();
    }

    @Bean CsrfTokenRepository csrfTokenRepository() {
        HttpSessionCsrfTokenRepository csrf = new HttpSessionCsrfTokenRepository();
        csrf.setHeaderName("X-XSRF-TOKEN");
        return new CsrfTokenRepository() {
            @Override public CsrfToken generateToken(jakarta.servlet.http.HttpServletRequest request) {
                CsrfToken generated = csrf.generateToken(request);
                return new DefaultCsrfToken("X-XSRF-TOKEN", generated.getParameterName(), generated.getToken());
            }
            @Override public void saveToken(CsrfToken token, jakarta.servlet.http.HttpServletRequest request,
                                            jakarta.servlet.http.HttpServletResponse response) {
                csrf.saveToken(token, request, response);
            }
            @Override public CsrfToken loadToken(jakarta.servlet.http.HttpServletRequest request) {
                CsrfToken stored = csrf.loadToken(request);
                return stored == null ? null : new DefaultCsrfToken("X-XSRF-TOKEN", stored.getParameterName(), stored.getToken());
            }
        };
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, CsrfTokenRepository csrf,
            SecurityContextRepository contextRepository,
            SessionAuthenticationStrategy sessionAuthenticationStrategy) throws Exception {
        CsrfTokenRequestAttributeHandler handler = new CsrfTokenRequestAttributeHandler();
        http.csrf(config -> config.csrfTokenRepository(csrf).csrfTokenRequestHandler(handler))
            .securityContext(context -> context.securityContextRepository(contextRepository))
            .authorizeHttpRequests(auth -> auth
                .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                .requestMatchers("/actuator/health", "/api/v1/auth/register", "/api/v1/auth/login", "/api/v1/auth/csrf").permitAll()
                .requestMatchers("/v3/api-docs/**", "/swagger-ui/**").permitAll()
                .anyRequest().authenticated())
            .sessionManagement(session -> session.sessionAuthenticationStrategy(sessionAuthenticationStrategy))
            .exceptionHandling(ex -> ex
                .authenticationEntryPoint((request,response,error)->writeError(response,401,"AUTHENTICATION_REQUIRED","Authentication is required"))
                .accessDeniedHandler((request,response,error)->writeError(response,403,
                    error instanceof org.springframework.security.web.csrf.CsrfException ? "CSRF_INVALID" : "ACCESS_DENIED",
                    error instanceof org.springframework.security.web.csrf.CsrfException ? "A valid CSRF token is required" : "Access denied")))
            .logout(logout -> logout.disable())
            ;
        return http.build();
    }

    private static void writeError(jakarta.servlet.http.HttpServletResponse response,int status,String code,String detail) throws java.io.IOException {
        response.setStatus(status); response.setContentType("application/json"); response.setCharacterEncoding("UTF-8");
        response.getWriter().write("{\"type\":\"https://agriconnentor.local/errors/"+code.toLowerCase(java.util.Locale.ROOT)+"\",\"title\":\""+(status==401?"Unauthorized":"Forbidden")+"\",\"status\":"+status+",\"code\":\""+code+"\",\"detail\":\""+detail+"\",\"fieldErrors\":[],\"correlationId\":\""+java.util.UUID.randomUUID()+"\"}");
    }

    @Bean AuthenticationManager authenticationManager(AuthenticationConfiguration configuration) throws Exception {
        return configuration.getAuthenticationManager();
    }
}
