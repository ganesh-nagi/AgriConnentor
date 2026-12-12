package com.agriconnentor.security;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {
    private final JdbcTemplate jdbc;
    private final PasswordEncoder encoder;
    private final AuthenticationManager authenticationManager;
    private final SecurityContextRepository contextRepository;
    private final SessionAuthenticationStrategy sessionAuthenticationStrategy;
    private final CsrfTokenRepository csrfRepository;

    public AuthController(JdbcTemplate jdbc, PasswordEncoder encoder, AuthenticationManager authenticationManager,
                          SecurityContextRepository contextRepository,
                          SessionAuthenticationStrategy sessionAuthenticationStrategy,
                          CsrfTokenRepository csrfRepository) {
        this.jdbc = jdbc; this.encoder = encoder; this.authenticationManager = authenticationManager;
        this.contextRepository = contextRepository; this.sessionAuthenticationStrategy = sessionAuthenticationStrategy;
        this.csrfRepository = csrfRepository;
    }

    public record Registration(@Email @NotBlank @Size(max = 254) String email,
            @NotBlank @Size(min = 10, max = 72) String password,
            @NotBlank @Size(min = 2, max = 120) String fullName,
            @Pattern(regexp = "^$|^\\+?[0-9]{10,15}$") String phone,
            @NotBlank String accountType) {}
    public record Login(@Email @NotBlank String email, @NotBlank String password) {}
    public record CurrentUser(long id, String email, String fullName, List<String> roles, List<String> permissions) {}

    @GetMapping("/csrf")
    Map<String, String> csrf(CsrfToken token) { return Map.of("token", token.getToken()); }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    CurrentUser register(@Valid @RequestBody Registration body) {
        String email = body.email().trim().toLowerCase(Locale.ROOT);
        List<String> roles=AuthPolicy.rolesFor(body.accountType());
        String password = body.password();
        AuthPolicy.validatePassword(password);
        try {
            Long id = jdbc.queryForObject("insert into users(email,phone,password_hash,full_name) values (?,?,?,?) returning id",
                    Long.class, email, blankToNull(body.phone()), encoder.encode(password), body.fullName().trim());
            roles.forEach(role -> jdbc.update("insert into user_roles(user_id,role) values (?,?)", id, role));
            jdbc.update("insert into user_profiles(user_id) values (?)", id);
            if (roles.contains("TRANSPORTER")) jdbc.update("insert into transporter_profiles(user_id) values (?)", id);
            return userById(id);
        } catch (DuplicateKeyException ex) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with that email or phone already exists");
        }
    }

    @PostMapping("/login")
    CurrentUser login(@Valid @RequestBody Login body, HttpServletRequest request, HttpServletResponse response) {
        String email = body.email().trim().toLowerCase(Locale.ROOT);
        var rows = jdbc.query("select id,failed_login_count,locked_until from users where email=?", (rs, n) ->
                new Object[]{rs.getLong(1), rs.getInt(2), rs.getObject(3, java.time.OffsetDateTime.class)}, email);
        if (!rows.isEmpty()) {
            Object[] row = rows.getFirst();
            if (row[2] != null && ((java.time.OffsetDateTime) row[2]).isAfter(java.time.OffsetDateTime.now())) {
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Login temporarily unavailable");
            }
        }
        try {
            Authentication auth = authenticationManager.authenticate(new UsernamePasswordAuthenticationToken(email, body.password()));
            jdbc.update("update users set failed_login_count=0,locked_until=null where email=?", email);
            request.getSession(true);
            sessionAuthenticationStrategy.onAuthentication(auth, request, response);
            SecurityContext context = SecurityContextHolder.createEmptyContext();
            context.setAuthentication(auth);
            SecurityContextHolder.setContext(context);
            contextRepository.saveContext(context, request, response);
            csrfRepository.saveToken(null, request, response);
            return userByEmail(email);
        } catch (AuthenticationException ex) {
            if (!rows.isEmpty()) jdbc.update("update users set failed_login_count=failed_login_count+1, locked_until=case when failed_login_count >= 4 then now()+interval '15 minutes' else locked_until end where email=?", email);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Email or password is incorrect");
        }
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void logout(HttpServletRequest request, HttpServletResponse response) {
        SecurityContextHolder.clearContext();
        var session = request.getSession(false);
        if (session != null) session.invalidate();
        csrfRepository.saveToken(null, request, response);
    }

    @GetMapping("/me") CurrentUser me(Authentication auth) { return userByEmail(auth.getName()); }

    @PostMapping("/password-change")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void changePassword(@Valid @RequestBody PasswordChange body, Authentication auth) {
        Long id = jdbc.queryForObject("select id from users where email=?", Long.class, auth.getName());
        String hash = jdbc.queryForObject("select password_hash from users where id=?", String.class, id);
        if (!encoder.matches(body.currentPassword(), hash)) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Current password is incorrect");
        try { AuthPolicy.validatePassword(body.newPassword()); }
        catch (IllegalArgumentException ex) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "New password does not meet requirements"); }
        jdbc.update("update users set password_hash=?,updated_at=now() where id=?", encoder.encode(body.newPassword()), id);
    }
    public record PasswordChange(@NotBlank String currentPassword, @NotBlank @Size(min=10,max=72) String newPassword) {}

    private CurrentUser userById(long id) {
        return jdbc.queryForObject("select id,email,full_name from users where id=?", (rs, n) -> current(rs.getLong(1),rs.getString(2),rs.getString(3)), id);
    }
    private CurrentUser userByEmail(String email) {
        return jdbc.queryForObject("select id,email,full_name from users where email=?", (rs, n) -> current(rs.getLong(1),rs.getString(2),rs.getString(3)), email);
    }
    private CurrentUser current(long id, String email, String name) {
        List<String> roles = jdbc.query("select role from user_roles where user_id=? order by role", (rs,n)->rs.getString(1), id);
        return new CurrentUser(id,email,name,roles,roles);
    }
    private static String blankToNull(String value) { return value == null || value.isBlank() ? null : value.trim(); }
}
