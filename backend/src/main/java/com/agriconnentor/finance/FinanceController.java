package com.agriconnentor.finance;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1")
public class FinanceController {
    private final JdbcTemplate jdbc;

    public FinanceController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public record SimulationRequest(@NotNull Boolean acknowledgeSimulation) {}

    @GetMapping("/finance/obligations")
    List<Map<String,Object>> obligations(Authentication auth) {
        long actor = userId(auth);
        return jdbc.queryForList("""
            select p.id,p.order_id \"orderId\",p.transport_assignment_id \"transportAssignmentId\",p.kind,
                   p.payer_user_id \"payerUserId\",payer.full_name \"payerName\",p.payee_user_id \"payeeUserId\",
                   payee.full_name \"payeeName\",p.amount,p.currency,p.status,t.reference,p.created_at \"createdAt\",
                   p.updated_at \"updatedAt\",(p.payer_user_id=?) \"canSimulate\",true \"simulatedOnly\"
            from payment_obligations p join users payer on payer.id=p.payer_user_id
            join users payee on payee.id=p.payee_user_id
            left join payment_transactions t on t.obligation_id=p.id and t.status='SIMULATED_SUCCEEDED'
            where p.payer_user_id=? or p.payee_user_id=? order by p.created_at desc,p.id desc
            """, actor, actor, actor);
    }

    @GetMapping("/orders/{id}/financial-summary")
    Map<String,Object> financialSummary(@PathVariable long id, Authentication auth) {
        long actor = userId(auth);
        List<Map<String,Object>> rows = jdbc.queryForList("""
            select id,seller_id,buyer_id,quantity,unit,unit_price,total_amount,transport_charge,status
            from orders where id=?
            """, id);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        Map<String,Object> order = rows.getFirst();
        if (number(order.get("seller_id")) != actor && number(order.get("buyer_id")) != actor) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        List<Map<String,Object>> obligations = jdbc.queryForList("""
            select kind,status,amount,payer_user_id \"payerUserId\",payee_user_id \"payeeUserId\",
                   transport_assignment_id \"transportAssignmentId\"
            from payment_obligations where order_id=? and status <> 'CANCELLED' order by created_at desc,id desc
            """, id);
        Map<String,Object> produce = obligations.stream().filter(row -> "PRODUCE".equals(row.get("kind"))).findFirst().orElse(null);
        Map<String,Object> transport = obligations.stream().filter(row -> "TRANSPORT".equals(row.get("kind"))).findFirst().orElse(null);
        var result = new LinkedHashMap<String,Object>();
        result.put("orderId", id);
        result.put("quantity", order.get("quantity"));
        result.put("unit", order.get("unit"));
        result.put("unitPrice", order.get("unit_price"));
        result.put("produceAmount", order.get("total_amount"));
        result.put("producePaymentStatus", produce == null ? "NOT_CREATED" : produce.get("status"));
        result.put("freightCharge", order.get("transport_charge"));
        result.put("freightPayer", transport == null ? "NOT_APPROVED" : (number(transport.get("payerUserId")) == number(order.get("buyer_id")) ? "BUYER" : "SELLER"));
        result.put("freightPaymentStatus", transport == null ? "NOT_CREATED" : transport.get("status"));
        java.math.BigDecimal produceTotal = (java.math.BigDecimal)order.get("total_amount");
        java.math.BigDecimal freightTotal = order.get("transport_charge") != null
            ? (java.math.BigDecimal)order.get("transport_charge") : java.math.BigDecimal.ZERO;
        result.put("buyerExpenditure", produceTotal.add(
            "BUYER".equals(result.get("freightPayer")) ? freightTotal : java.math.BigDecimal.ZERO));
        result.put("sellerProceeds", produceTotal.subtract(
            "SELLER".equals(result.get("freightPayer")) ? freightTotal : java.math.BigDecimal.ZERO));
        result.put("settlementLabel", "DEMO / SIMULATED — no real money moved");
        result.put("simulated", true);
        return result;
    }

    @PostMapping("/payment-obligations/{id}/simulate-payment")
    @Transactional
    Map<String,Object> simulatePayment(@PathVariable long id,
            @RequestHeader("Idempotency-Key") String key,
            @Valid @RequestBody SimulationRequest body,
            Authentication auth) {
        if (!Boolean.TRUE.equals(body.acknowledgeSimulation())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "SIMULATION_ACKNOWLEDGEMENT_REQUIRED");
        }
        UUID requestKey;
        try { requestKey = UUID.fromString(key); }
        catch (IllegalArgumentException ex) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "IDEMPOTENCY_KEY_MUST_BE_UUID_V4"); }
        if (requestKey.version() != 4) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "IDEMPOTENCY_KEY_MUST_BE_UUID_V4");

        long actor = userId(auth);
        String operation = "POST /api/v1/payment-obligations/" + id + "/simulate-payment";
        String requestHash = sha256(id + "|" + body.acknowledgeSimulation());
        jdbc.update("""
            insert into idempotency_keys(user_id,operation,request_key,request_hash)
            values (?,?,?,?) on conflict(user_id,operation,request_key) do nothing
            """, actor, operation, requestKey.toString(), requestHash);
        Map<String,Object> keyRow = jdbc.queryForMap("""
            select request_hash,response_body::text response_body from idempotency_keys
            where user_id=? and operation=? and request_key=? for update
            """, actor, operation, requestKey.toString());
        if (!requestHash.equals(keyRow.get("request_hash"))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "IDEMPOTENCY_CONFLICT");
        }
        if (keyRow.get("response_body") != null) {
            Map<String,Object> transaction = jdbc.queryForMap("""
                select p.order_id \"orderId\",p.kind,t.amount,t.status,t.reference,p.id \"obligationId\"
                from payment_transactions t join payment_obligations p on p.id=t.obligation_id
                where p.id=? and t.status='SIMULATED_SUCCEEDED'
                """, id);
            return Map.of("obligationId", id, "orderId", transaction.get("orderId"), "kind", transaction.get("kind"),
                "amount", transaction.get("amount"), "status", "SIMULATED_PAID", "reference", transaction.get("reference"),
                "simulated", true, "message", "DEMO / SIMULATED — no real money moved");
        }

        List<Map<String,Object>> obligations = jdbc.queryForList("""
            select id,order_id,kind,payer_user_id,payee_user_id,amount,status from payment_obligations where id=? for update
            """, id);
        if (obligations.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        Map<String,Object> obligation = obligations.getFirst();
        if (number(obligation.get("payer_user_id")) != actor) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if (!"PENDING".equals(obligation.get("status"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "PAYMENT_OBLIGATION_NOT_PENDING");

        String reference = "SIM-" + UUID.randomUUID().toString().replace("-", "").toUpperCase(java.util.Locale.ROOT);
        jdbc.update("insert into payment_transactions(obligation_id,amount,status,is_simulated,reference,created_by_user_id) values (?,?,'SIMULATED_SUCCEEDED',true,?,?)",
            id, obligation.get("amount"), reference, actor);
        int changed = jdbc.update("update payment_obligations set status='SIMULATED_PAID',updated_at=now(),version=version+1 where id=? and status='PENDING'", id);
        if (changed != 1) throw new ResponseStatusException(HttpStatus.CONFLICT, "PAYMENT_OBLIGATION_NOT_PENDING");

        Map<String,Object> result = Map.of("obligationId", id, "orderId", obligation.get("order_id"), "kind", obligation.get("kind"),
            "amount", obligation.get("amount"), "status", "SIMULATED_PAID", "reference", reference,
            "simulated", true, "message", "DEMO / SIMULATED — no real money moved");
        jdbc.update("""
            update idempotency_keys set response_status=200,
                response_body=jsonb_build_object('obligationId',?,'orderId',?,'kind',?,'amount',?,
                    'status','SIMULATED_PAID','reference',?,'simulated',true,
                    'message','DEMO / SIMULATED — no real money moved')
            where user_id=? and operation=? and request_key=?
            """, id, obligation.get("order_id"), obligation.get("kind"), obligation.get("amount"), reference,
            actor, operation, requestKey.toString());
        jdbc.update("insert into audit_events(actor_user_id,action,entity_type,entity_id,details) values (?,'PAYMENT_SIMULATED','PAYMENT_OBLIGATION',?,jsonb_build_object('kind',?,'amount',?,'simulated',true))",
            actor, id, obligation.get("kind"), obligation.get("amount"));
        return result;
    }

    private long userId(Authentication auth) { return jdbc.queryForObject("select id from users where email=?", Long.class, auth.getName()); }
    private long number(Object value) { return ((Number)value).longValue(); }
    private String sha256(String value) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8))); }
        catch (Exception ex) { throw new IllegalStateException("SHA-256 is unavailable", ex); }
    }
}
