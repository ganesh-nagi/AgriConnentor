package com.agriconnentor.admin;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/admin")
@PreAuthorize("hasRole('ADMIN')")
public class AdminController {
    private final JdbcTemplate jdbc;
    public AdminController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public record UserStatus(@NotBlank String status) {}

    @GetMapping("/users")
    List<Map<String,Object>> users(@RequestParam(defaultValue="0") int page,
                                   @RequestParam(defaultValue="50") int size) {
        int limit = Math.clamp(size, 1, 100), offset = Math.max(page,0) * limit;
        return jdbc.queryForList("""
            select u.id,u.email,u.full_name \"fullName\",u.account_status \"accountStatus\",u.created_at \"createdAt\",
                   string_agg(r.role,',' order by r.role) roles
            from users u left join user_roles r on r.user_id=u.id
            group by u.id order by u.created_at desc,u.id desc limit ? offset ?
            """, limit, offset);
    }

    @PatchMapping("/users/{id}/status")
    @Transactional
    Map<String,Object> updateUserStatus(@PathVariable long id,@Valid @RequestBody UserStatus body,Authentication auth) {
        String status = body.status().trim().toUpperCase(java.util.Locale.ROOT);
        if (!List.of("ACTIVE","LOCKED","DISABLED").contains(status)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"ACCOUNT_STATUS_INVALID");
        long actor = jdbc.queryForObject("select id from users where email=?",Long.class,auth.getName());
        List<Map<String,Object>> target = jdbc.queryForList("select id,account_status from users where id=? for update",id);
        if (target.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        boolean admin = jdbc.queryForObject("select count(*)>0 from user_roles where user_id=? and role='ADMIN'",Boolean.class,id);
        if (admin && !"ACTIVE".equals(status) && actor==id) throw new ResponseStatusException(HttpStatus.CONFLICT,"ADMIN_CANNOT_DISABLE_SELF");
        if (admin && !"ACTIVE".equals(status)) {
            int activeAdmins = jdbc.queryForObject("select count(*) from users u join user_roles r on r.user_id=u.id where r.role='ADMIN' and u.account_status='ACTIVE'",Integer.class);
            if (activeAdmins <= 1) throw new ResponseStatusException(HttpStatus.CONFLICT,"LAST_ACTIVE_ADMIN");
        }
        jdbc.update("update users set account_status=?,updated_at=now(),version=version+1 where id=?",status,id);
        jdbc.update("insert into audit_events(actor_user_id,action,entity_type,entity_id,details) values (?,'USER_STATUS_CHANGED','USER',?,jsonb_build_object('status',?))",actor,id,status);
        return Map.of("id",id,"accountStatus",status);
    }

    @GetMapping("/market-data/imports")
    List<Map<String,Object>> imports(@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="50") int size) {
        int limit=Math.clamp(size,1,100),offset=Math.max(page,0)*limit;
        return jdbc.queryForList("""
            select i.id,s.code \"sourceCode\",s.display_name \"sourceName\",s.is_synthetic \"synthetic\",
                   i.status,i.rows_fetched \"rowsFetched\",i.rows_accepted \"rowsAccepted\",i.rows_rejected \"rowsRejected\",
                   i.started_at \"startedAt\",i.finished_at \"finishedAt\",u.email \"triggeredBy\"
            from market_data_imports i join market_data_sources s on s.id=i.source_id
            left join users u on u.id=i.triggered_by_user_id order by i.started_at desc,i.id desc limit ? offset ?
            """,limit,offset);
    }

    @GetMapping("/market-data/imports/{id}")
    Map<String,Object> importDetail(@PathVariable long id) {
        List<Map<String,Object>> rows=jdbc.queryForList("""
            select i.id,s.code \"sourceCode\",s.display_name \"sourceName\",s.is_synthetic \"synthetic\",i.status,
                   i.rows_fetched \"rowsFetched\",i.rows_accepted \"rowsAccepted\",i.rows_rejected \"rowsRejected\",
                   i.started_at \"startedAt\",i.finished_at \"finishedAt\",i.error_summary \"errorSummary\"
            from market_data_imports i join market_data_sources s on s.id=i.source_id where i.id=?
            """,id);
        if(rows.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        Map<String,Object> result=new java.util.LinkedHashMap<>(rows.getFirst());
        result.put("errors",jdbc.queryForList("select row_reference \"rowReference\",error_message \"message\" from market_data_import_errors where import_id=? order by id limit 500",id));
        return result;
    }

    @GetMapping("/audit-events")
    List<Map<String,Object>> auditEvents(@RequestParam(required=false) Long actorId,
            @RequestParam(required=false) String entityType,@RequestParam(defaultValue="0") int page,
            @RequestParam(defaultValue="100") int size) {
        StringBuilder sql=new StringBuilder("select id,actor_user_id \"actorUserId\",action,entity_type \"entityType\",entity_id \"entityId\",details,correlation_id \"correlationId\",occurred_at \"occurredAt\" from audit_events where true");
        List<Object> args=new ArrayList<>();
        if(actorId!=null){sql.append(" and actor_user_id=?");args.add(actorId);}
        if(entityType!=null&&!entityType.isBlank()){sql.append(" and entity_type=?");args.add(entityType.trim().toUpperCase(java.util.Locale.ROOT));}
        int limit=Math.clamp(size,1,200),offset=Math.max(page,0)*limit;sql.append(" order by occurred_at desc,id desc limit ? offset ?");args.add(limit);args.add(offset);
        return jdbc.queryForList(sql.toString(),args.toArray());
    }

    @GetMapping("/health-summary")
    Map<String,Object> healthSummary() {
        String database=jdbc.queryForObject("select current_database()",String.class);
        Map<String,Object> result=new java.util.LinkedHashMap<>();
        result.put("status","UP");result.put("database",database);
        result.put("activeUsers",jdbc.queryForObject("select count(*) from users where account_status='ACTIVE'",Long.class));
        result.put("pendingImports",jdbc.queryForObject("select count(*) from market_data_imports where status='RUNNING'",Long.class));
        result.put("pendingPaymentObligations",jdbc.queryForObject("select count(*) from payment_obligations where status='PENDING'",Long.class));
        result.put("latestImportAt",jdbc.queryForList("select max(finished_at) latest from market_data_imports").getFirst().get("latest"));
        return result;
    }
}
