package com.agriconnentor.trading;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1")
public class TradingController {
    private final JdbcTemplate jdbc;
    public TradingController(JdbcTemplate jdbc) { this.jdbc=jdbc; }

    public record OfferInput(@NotNull @DecimalMin("0.001") @Digits(integer=9,fraction=3) BigDecimal requestedQuantity,
        @NotNull @DecimalMin("0.01") @Digits(integer=12,fraction=2) BigDecimal offeredPrice,
        LocalDate requiredDeliveryDate,@Size(max=500) String deliveryInfo) {}
    public record AllocationInput(@DecimalMin("0.001") @Digits(integer=9,fraction=3) BigDecimal requestedQuantity) {}
    public record AgreementInput(@NotNull @DecimalMin("0.001") @Digits(integer=9,fraction=3) BigDecimal negotiatedQuantity,
        @NotNull @DecimalMin("0.01") @Digits(integer=12,fraction=2) BigDecimal negotiatedUnitPrice,
        @NotNull LocalDate deliveryDate,@NotBlank @Size(max=300) String deliveryAddress,@Size(max=2000) String termsNotes,
        @Size(max=80) String destinationState,@Size(max=80) String destinationDistrict) {}
    public record ConfirmInput(@NotNull Integer agreementVersion,@NotNull @DecimalMin("0.001") @Digits(integer=9,fraction=3) BigDecimal allocatedQuantity) {}
    private record Destination(String state,String district) {}

    @PostMapping("/listings/{listingId}/offers") @PreAuthorize("hasRole('BUYER')") @Transactional
    @ResponseStatus(HttpStatus.CREATED)
    Map<String,Object> submitOffer(@PathVariable long listingId,@Valid @RequestBody OfferInput body,Authentication auth) {
        long buyer=userId(auth);
        var listings=jdbc.query("select seller_id,available_quantity,min_purchase_quantity,status,sale_by_date from produce_listings where id=? for update",
            (rs,n)->new Object[]{rs.getLong(1),rs.getBigDecimal(2),rs.getBigDecimal(3),rs.getString(4),rs.getObject(5,LocalDate.class)},listingId);
        if(listings.isEmpty()) throw notFound(); Object[] l=listings.getFirst();
        if(((Number)l[0]).longValue()==buyer) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"SELF_TRADING_FORBIDDEN");
        if(!List.of("PUBLISHED","PARTIALLY_SOLD").contains(l[3]) || (l[4]!=null && ((LocalDate)l[4]).isBefore(LocalDate.now()))) throw new ResponseStatusException(HttpStatus.CONFLICT,"LISTING_NOT_AVAILABLE");
        BigDecimal quantity=body.requestedQuantity();
        if(quantity.compareTo((BigDecimal)l[2])<0) throw bad("Offer quantity is below the listing minimum");
        if(body.requiredDeliveryDate()!=null && body.requiredDeliveryDate().isBefore(LocalDate.now())) throw bad("Delivery date cannot be in the past");
        try {
            Long id=jdbc.queryForObject("insert into offers(listing_id,buyer_id,requested_quantity,offered_price,required_delivery_date,delivery_info,expires_at,status) values (?,?,?,?,?,?,now()+interval '72 hours','SUBMITTED') returning id",
                Long.class,listingId,buyer,quantity,body.offeredPrice(),body.requiredDeliveryDate(),blank(body.deliveryInfo()));
            return offer(id,buyer);
        } catch(DuplicateKeyException duplicate) {
            throw conflict("An active offer already exists for this buyer and listing");
        }
    }

    @GetMapping("/listings/{listingId}/offers") @PreAuthorize("hasRole('SELLER')")
    List<Map<String,Object>> listingOffers(@PathVariable long listingId,Authentication auth) {
        requireSellerListing(listingId,userId(auth));
        return jdbc.queryForList("select o.id,o.listing_id \"listingId\",o.buyer_id \"buyerId\",u.full_name \"buyerName\",o.requested_quantity \"requestedQuantity\",o.offered_price \"offeredPrice\",o.requested_quantity*o.offered_price \"potentialRevenue\",o.required_delivery_date \"requiredDeliveryDate\",o.delivery_info \"deliveryInfo\",o.expires_at \"expiresAt\",o.status,o.created_at \"createdAt\" from offers o join users u on u.id=o.buyer_id where o.listing_id=? order by o.created_at desc",listingId);
    }

    @GetMapping("/offers/mine") @PreAuthorize("hasRole('BUYER')")
    List<Map<String,Object>> myOffers(Authentication auth) {
        return jdbc.queryForList("select o.id,o.listing_id \"listingId\",l.title \"listingTitle\",o.requested_quantity \"requestedQuantity\",o.offered_price \"offeredPrice\",o.requested_quantity*o.offered_price \"potentialRevenue\",o.status,o.expires_at \"expiresAt\",o.created_at \"createdAt\" from offers o join produce_listings l on l.id=o.listing_id where o.buyer_id=? order by o.created_at desc",userId(auth));
    }

    @PostMapping("/offers/{id}/withdraw") @PreAuthorize("hasRole('BUYER')") @Transactional
    Map<String,Object> withdrawOffer(@PathVariable long id,Authentication auth) {
        int changed=jdbc.update("update offers set status='WITHDRAWN',updated_at=now(),version=version+1 where id=? and buyer_id=? and status='SUBMITTED' and expires_at>now()",id,userId(auth));
        if(changed==0) throw conflict("Offer cannot be withdrawn in its current state"); return Map.of("id",id,"status","WITHDRAWN");
    }

    @PostMapping("/offers/{id}/decline") @PreAuthorize("hasRole('SELLER')") @Transactional
    Map<String,Object> declineOffer(@PathVariable long id,Authentication auth) {
        Map<String,Object> row=offerRow(id); requireSellerListing(((Number)row.get("listingId")).longValue(),userId(auth));
        int changed=jdbc.update("update offers set status='DECLINED',updated_at=now(),version=version+1 where id=? and status='SUBMITTED'",id);
        if(changed==0) throw conflict("Offer cannot be declined in its current state"); return Map.of("id",id,"status","DECLINED");
    }

    @PostMapping("/offers/{id}/shortlist") @PreAuthorize("hasRole('SELLER')") @Transactional
    Map<String,Object> shortlist(@PathVariable long id,@RequestBody(required=false) AllocationInput body,Authentication auth) {
        Map<String,Object> o=offerRowForUpdate(id); long listingId=((Number)o.get("listingId")).longValue();
        requireSellerListing(listingId,userId(auth));
        var rows=jdbc.query("select available_quantity,min_purchase_quantity,status,sale_by_date from produce_listings where id=? for update",
            (rs,n)->new Object[]{rs.getBigDecimal(1),rs.getBigDecimal(2),rs.getString(3),rs.getObject(4,LocalDate.class)},listingId);
        Object[] l=rows.getFirst();
        if(!"SUBMITTED".equals(o.get("status")) || !isFuture(o.get("expiresAt"))) throw conflict("Offer is no longer active");
        if(!List.of("PUBLISHED","PARTIALLY_SOLD").contains(l[2])) throw conflict("Listing is not available");
        BigDecimal requested=body==null||body.requestedQuantity()==null?(BigDecimal)o.get("requestedQuantity"):body.requestedQuantity();
        if(requested.compareTo((BigDecimal)l[1])<0 || requested.compareTo((BigDecimal)o.get("requestedQuantity"))>0) throw bad("Allocation must be at least the minimum and no greater than the offer quantity");
        if(requested.compareTo((BigDecimal)l[0])>0) throw new ResponseStatusException(HttpStatus.CONFLICT,"INVENTORY_INSUFFICIENT");
        int allocation=requested.compareTo((BigDecimal)o.get("requestedQuantity"))<0?1:0;
        LocalDate saleBy=(LocalDate)l[3];
        Long reservation=jdbc.queryForObject("insert into inventory_reservations(listing_id,offer_id,quantity,allocation_approval,status,expires_at) values (?,?,?, ?, 'ACTIVE', least(now()+interval '24 hours',(select expires_at from offers where id=?),coalesce((?::date + 1)::timestamptz,'infinity'::timestamptz))) returning id",
            Long.class,listingId,id,requested,allocation==1?"PENDING_BUYER":"NOT_REQUIRED",id,saleBy);
        jdbc.update("update produce_listings set available_quantity=available_quantity-?,reserved_quantity=reserved_quantity+?,status='PARTIALLY_SOLD',updated_at=now(),version=version+1 where id=?",requested,requested,listingId);
        jdbc.update("update offers set status='RESERVED',updated_at=now(),version=version+1 where id=?",id);
        return Map.of("id",reservation,"offerId",id,"listingId",listingId,"quantity",requested,"allocationApproval",allocation==1?"PENDING_BUYER":"NOT_REQUIRED","status","ACTIVE");
    }

    @GetMapping("/reservations/mine")
    List<Map<String,Object>> myReservations(Authentication auth) {
        long actor=userId(auth);
        return jdbc.queryForList("select r.id,r.offer_id \"offerId\",r.listing_id \"listingId\",l.title \"listingTitle\",r.quantity,r.allocation_approval \"allocationApproval\",r.status,r.expires_at \"expiresAt\",o.buyer_id \"buyerId\",l.seller_id \"sellerId\" from inventory_reservations r join offers o on o.id=r.offer_id join produce_listings l on l.id=r.listing_id where o.buyer_id=? or l.seller_id=? order by r.expires_at desc",actor,actor);
    }

    @PostMapping("/reservations/{id}/allocation/approve") @PreAuthorize("hasRole('BUYER')") @Transactional
    Map<String,Object> approveAllocation(@PathVariable long id,Authentication auth) { return allocationDecision(id,auth,"APPROVED"); }
    @PostMapping("/reservations/{id}/allocation/reject") @PreAuthorize("hasRole('BUYER')") @Transactional
    Map<String,Object> rejectAllocation(@PathVariable long id,Authentication auth) {
        long actor=userId(auth); Map<String,Object> r=reservationForUpdate(id); if(((Number)r.get("buyerId")).longValue()!=actor) throw forbidden();
        if(!"ACTIVE".equals(r.get("status")) || !"PENDING_BUYER".equals(r.get("allocationApproval"))) throw conflict("Allocation is not awaiting approval");
        releaseLocked(r,"RELEASED"); jdbc.update("update inventory_reservations set allocation_approval='REJECTED' where id=?",id);
        return Map.of("id",id,"status","RELEASED","allocationApproval","REJECTED");
    }

    @PostMapping("/reservations/{id}/release") @Transactional
    Map<String,Object> release(@PathVariable long id,Authentication auth) {
        long actor=userId(auth); Map<String,Object> r=reservationForUpdate(id);
        if(actor!=((Number)r.get("buyerId")).longValue() && actor!=((Number)r.get("sellerId")).longValue()) throw forbidden();
        boolean released=releaseLocked(r,"RELEASED"); return Map.of("id",id,"released",released,"status",released?"RELEASED":r.get("status"));
    }

    @PostMapping("/offers/{id}/agreements") @Transactional
    public Map<String,Object> startAgreement(@PathVariable long id,Authentication auth) {
        long actor=userId(auth); Map<String,Object> o=offerRowForUpdate(id); long listingId=((Number)o.get("listingId")).longValue();
        if(actor!=((Number)o.get("buyerId")).longValue() && actor!=sellerId(listingId)) throw forbidden();
        var rows=jdbc.query("select r.id,r.quantity,r.allocation_approval,r.status,r.expires_at,l.unit,l.pickup_address,l.min_purchase_quantity from inventory_reservations r join produce_listings l on l.id=r.listing_id where r.offer_id=? and r.status='ACTIVE' for update of r",
            (rs,n)->new Object[]{rs.getLong(1),rs.getBigDecimal(2),rs.getString(3),rs.getString(4),rs.getObject(5,java.time.OffsetDateTime.class),rs.getString(6),rs.getString(7),rs.getBigDecimal(8)},id);
        if(rows.isEmpty()) throw conflict("An active reservation is required"); Object[] r=rows.getFirst();
        if(!((java.time.OffsetDateTime)r[4]).isAfter(java.time.OffsetDateTime.now())) throw new ResponseStatusException(HttpStatus.CONFLICT,"RESERVATION_EXPIRED");
        if("PENDING_BUYER".equals(r[2])) throw conflict("Buyer approval is required for the partial allocation");
        if("REJECTED".equals(r[2])) throw conflict("Rejected allocation cannot be negotiated");
        Long existing=jdbc.query("select id from agreements where offer_id=?",(rs,n)->rs.getLong(1),id).stream().findFirst().orElse(null);
        if(existing!=null) return agreement(existing,actor);
        LocalDate delivery=o.get("requiredDeliveryDate")==null?LocalDate.now():((java.sql.Date)o.get("requiredDeliveryDate")).toLocalDate();
        long buyerId=((Number)o.get("buyerId")).longValue();
        BuyerDeliveryDefaults buyerDelivery=defaultBuyerDelivery(buyerId,(String)r[6]);
        Long agreement=jdbc.queryForObject("insert into agreements(offer_id,listing_id,seller_id,buyer_id,status,negotiated_quantity,negotiated_unit_price,unit,delivery_date,delivery_address,destination_state,destination_district) values (?,?,?,?,'AWAITING_CONFIRMATION',?,?,?,?,?,?,?) returning id",
            Long.class,id,listingId,sellerId(listingId),buyerId,r[1],o.get("offeredPrice"),r[5],delivery,buyerDelivery.deliveryAddress(),buyerDelivery.state(),buyerDelivery.district());
        revise(agreement,1,(BigDecimal)r[1],(BigDecimal)o.get("offeredPrice"),(String)r[5],delivery,buyerDelivery.deliveryAddress(),buyerDelivery.state(),buyerDelivery.district(),null,actor);
        jdbc.update("update offers set status='ACCEPTED_FOR_AGREEMENT',updated_at=now(),version=version+1 where id=?",id);
        return agreement(agreement,actor);
    }

    @GetMapping("/agreements/mine")
    List<Map<String,Object>> myAgreements(Authentication auth) {
        long actor=userId(auth);
        return jdbc.queryForList("select a.id,a.offer_id \"offerId\",a.listing_id \"listingId\",l.title \"listingTitle\",c.name commodity,s.full_name \"sellerName\",b.full_name \"buyerName\",a.seller_id \"sellerId\",a.buyer_id \"buyerId\",a.status,a.negotiated_quantity \"negotiatedQuantity\",a.negotiated_unit_price \"negotiatedUnitPrice\",a.unit,a.delivery_date \"deliveryDate\",a.destination_state \"destinationState\",a.destination_district \"destinationDistrict\",a.agreement_version \"agreementVersion\",exists(select 1 from agreement_confirmations ac where ac.agreement_id=a.id and ac.agreement_version=a.agreement_version and ac.party_role=case when a.seller_id=? then 'SELLER' else 'BUYER' end) \"youConfirmedVersion\",a.updated_at \"updatedAt\" from agreements a join produce_listings l on l.id=a.listing_id join commodities c on c.id=l.commodity_id join users s on s.id=a.seller_id join users b on b.id=a.buyer_id where a.seller_id=? or a.buyer_id=? order by a.updated_at desc",actor,actor,actor);
    }
    @GetMapping("/agreements/{id}") Map<String,Object> getAgreement(@PathVariable long id,Authentication auth) { return agreement(id,userId(auth)); }
    @GetMapping("/agreements/{id}/revisions") List<Map<String,Object>> revisions(@PathVariable long id,Authentication auth) {
        long actor=userId(auth); requireAgreementParty(id,actor);
        return jdbc.queryForList("select agreement_version \"agreementVersion\",negotiated_quantity \"negotiatedQuantity\",negotiated_unit_price \"negotiatedUnitPrice\",unit,delivery_date \"deliveryDate\",delivery_address \"deliveryAddress\",destination_state \"destinationState\",destination_district \"destinationDistrict\",terms_notes \"termsNotes\",revised_at \"revisedAt\" from agreement_revisions where agreement_id=? order by agreement_version",id);
    }

    @PutMapping("/agreements/{id}") @Transactional
    public Map<String,Object> editAgreement(@PathVariable long id,@Valid @RequestBody AgreementInput body,Authentication auth) {
        long actor=userId(auth); Map<String,Object> a=agreementRowForUpdate(id);requireParty(a,actor);
        if(List.of("CONFIRMED","REJECTED","EXPIRED","CANCELLED").contains(a.get("status"))) throw conflict("Agreement is no longer editable");
        if(body.deliveryDate().isBefore(LocalDate.now())) throw bad("Delivery date cannot be in the past");
        Map<String,Object> r=reservationForAgreement(id);
        if(!"ACTIVE".equals(r.get("status")) || !isFuture(r.get("expiresAt"))) throw new ResponseStatusException(HttpStatus.CONFLICT,"RESERVATION_EXPIRED");
        BigDecimal min=jdbc.queryForObject("select min_purchase_quantity from produce_listings where id=?",BigDecimal.class,a.get("listingId"));
        if(body.negotiatedQuantity().compareTo(min)<0 || body.negotiatedQuantity().compareTo((BigDecimal)r.get("quantity"))>0) throw bad("Negotiated quantity must remain within the reserved allocation");
        Destination destination=body.destinationState()==null && body.destinationDistrict()==null
            ? new Destination((String)a.get("destinationState"),(String)a.get("destinationDistrict"))
            : destination(body.destinationState(),body.destinationDistrict());
        int version=((Number)a.get("agreementVersion")).intValue()+1;
        jdbc.update("update agreements set negotiated_quantity=?,negotiated_unit_price=?,delivery_date=?,delivery_address=?,destination_state=?,destination_district=?,terms_notes=?,agreement_version=?,status='AWAITING_CONFIRMATION',updated_at=now(),version=version+1 where id=?",
            body.negotiatedQuantity(),body.negotiatedUnitPrice(),body.deliveryDate(),body.deliveryAddress().trim(),destination.state(),destination.district(),blank(body.termsNotes()),version,id);
        revise(id,version,body.negotiatedQuantity(),body.negotiatedUnitPrice(),(String)a.get("unit"),body.deliveryDate(),body.deliveryAddress().trim(),destination.state(),destination.district(),blank(body.termsNotes()),actor);
        return agreement(id,actor);
    }

    @PostMapping("/agreements/{id}/confirm") @Transactional
    Map<String,Object> confirmAgreement(@PathVariable long id,@Valid @RequestBody ConfirmInput body,Authentication auth) {
        long actor=userId(auth); Map<String,Object> a=agreementRowForUpdate(id);String role=requireParty(a,actor);
        if("CONFIRMED".equals(a.get("status"))) return Map.of("agreement",agreement(id,actor),"order",orderForAgreement(id,actor));
        if(!"AWAITING_CONFIRMATION".equals(a.get("status"))) throw conflict("Agreement is not awaiting confirmation");
        if(((Number)a.get("agreementVersion")).intValue()!=body.agreementVersion()) throw new ResponseStatusException(HttpStatus.CONFLICT,"AGREEMENT_VERSION_STALE");
        Map<String,Object> r=reservationForAgreement(id);
        if(!"ACTIVE".equals(r.get("status")) || !isFuture(r.get("expiresAt"))) throw new ResponseStatusException(HttpStatus.CONFLICT,"RESERVATION_EXPIRED");
        if("PENDING_BUYER".equals(r.get("allocationApproval"))) throw conflict("Buyer has not approved the partial allocation");
        BigDecimal quantity=body.allocatedQuantity(),reserved=(BigDecimal)r.get("quantity");
        BigDecimal min=jdbc.queryForObject("select min_purchase_quantity from produce_listings where id=?",BigDecimal.class,a.get("listingId"));
        if(quantity.compareTo(min)<0 || quantity.compareTo(reserved)>0 || quantity.compareTo((BigDecimal)a.get("negotiatedQuantity"))!=0) throw bad("Confirmed quantity must match the current agreement and reserved allocation");
        BigDecimal totalAmount = quantity.multiply((BigDecimal)a.get("negotiatedUnitPrice")).setScale(2, RoundingMode.HALF_UP);
        if(totalAmount.signum()<=0) throw bad("Order total amount must be greater than zero");
        jdbc.update("insert into agreement_confirmations(agreement_id,agreement_version,party_role,confirmed_by_user_id) values (?,?,?,?) on conflict(agreement_id,agreement_version,party_role) do nothing",id,body.agreementVersion(),role,actor);
        int confirmations=jdbc.queryForObject("select count(*) from agreement_confirmations where agreement_id=? and agreement_version=?",Integer.class,id,body.agreementVersion());
        if(confirmations<2) return Map.of("agreement",agreement(id,actor),"confirmed",true,"orderCreated",false);

        long listing=((Number)a.get("listingId")).longValue();
        jdbc.queryForObject("select id from produce_listings where id=? for update",Long.class,listing);
        BigDecimal released=reserved.subtract(quantity);
        jdbc.update("update produce_listings set reserved_quantity=reserved_quantity-?,committed_quantity=committed_quantity+?,available_quantity=available_quantity+?,status=case when status in ('PAUSED','CLOSED','EXPIRED') then status when available_quantity+? > 0 or (reserved_quantity-?) > 0 then 'PARTIALLY_SOLD' else 'SOLD_OUT' end,updated_at=now(),version=version+1 where id=?",
            reserved,quantity,released,released,reserved,listing);
        jdbc.update("update inventory_reservations set status='CONSUMED',released_at=now(),version=version+1 where id=? and status='ACTIVE'",r.get("id"));
        jdbc.update("update offers set status='CONVERTED',updated_at=now(),version=version+1 where id=?",a.get("offerId"));
        jdbc.update("update agreements set status='CONFIRMED',updated_at=now(),version=version+1 where id=?",id);
        String number="AC-"+UUID.randomUUID().toString().replace("-","").substring(0,16).toUpperCase(java.util.Locale.ROOT);
        Long orderId=jdbc.queryForObject("insert into orders(order_number,agreement_id,listing_id,seller_id,buyer_id,quantity,unit_price,total_amount,unit,delivery_date,delivery_address,destination_state,destination_district,status) values (?,?,?,?,?,?,?,?,?,?,?,?,?,'CONFIRMED') on conflict(agreement_id) do update set agreement_id=excluded.agreement_id returning id",
            Long.class,number,id,listing,a.get("sellerId"),a.get("buyerId"),quantity,a.get("negotiatedUnitPrice"),totalAmount,a.get("unit"),a.get("deliveryDate"),a.get("deliveryAddress"),a.get("destinationState"),a.get("destinationDistrict"));
        jdbc.update("insert into order_status_history(order_id,from_status,to_status,changed_by_user_id,reason) values (?,null,'CONFIRMED',?,'Agreement mutually confirmed')",orderId,actor);
        return Map.of("agreement",agreement(id,actor),"order",order(orderId,actor),"confirmed",true,"orderCreated",true);
    }

    @PostMapping("/agreements/{id}/reject") @Transactional Map<String,Object> rejectAgreement(@PathVariable long id,Authentication auth) {
        long actor=userId(auth);Map<String,Object>a=agreementRowForUpdate(id);requireParty(a,actor);
        if(!List.of("DRAFT","AWAITING_CONFIRMATION").contains(a.get("status")))throw conflict("Agreement cannot be rejected in its current state");
        jdbc.update("update agreements set status='REJECTED',updated_at=now(),version=version+1 where id=?",id);
        Map<String,Object> r=reservationForAgreement(id);releaseLocked(r,"RELEASED");return Map.of("id",id,"status","REJECTED");
    }
    @PostMapping("/agreements/{id}/cancel") @Transactional Map<String,Object> cancelAgreement(@PathVariable long id,Authentication auth) {
        long actor=userId(auth);Map<String,Object>a=agreementRowForUpdate(id);requireParty(a,actor);
        if(!List.of("DRAFT","AWAITING_CONFIRMATION").contains(a.get("status")))throw conflict("Agreement cannot be cancelled in its current state");
        jdbc.update("update agreements set status='CANCELLED',updated_at=now(),version=version+1 where id=?",id);
        Map<String,Object> r=reservationForAgreement(id);releaseLocked(r,"RELEASED");return Map.of("id",id,"status","CANCELLED");
    }

    @GetMapping("/orders") public List<Map<String,Object>> orders(Authentication auth) {
        long actor=userId(auth);return jdbc.queryForList("select o.id,o.order_number \"orderNumber\",o.listing_id \"listingId\",l.title \"listingTitle\",c.name commodity,s.full_name \"sellerName\",b.full_name \"buyerName\",o.seller_id \"sellerId\",o.buyer_id \"buyerId\",o.quantity,o.unit,o.unit_price \"unitPrice\",o.total_amount \"produceAmount\",o.transport_charge \"transportCharge\",o.delivery_date \"deliveryDate\",o.delivery_address \"deliveryAddress\",o.destination_state \"destinationState\",o.destination_district \"destinationDistrict\",l.pickup_address \"pickupAddress\",l.pickup_state \"pickupState\",l.pickup_district \"pickupDistrict\",l.pickup_latitude \"pickupLatitude\",l.pickup_longitude \"pickupLongitude\",o.status,o.confirmed_at \"confirmedAt\" from orders o join produce_listings l on l.id=o.listing_id join commodities c on c.id=l.commodity_id join users s on s.id=o.seller_id join users b on b.id=o.buyer_id where o.seller_id=? or o.buyer_id=? order by o.confirmed_at desc",actor,actor);
    }
    @GetMapping("/orders/{id}") public Map<String,Object> getOrder(@PathVariable long id,Authentication auth) { return order(id,userId(auth)); }
    @GetMapping("/orders/{id}/history") List<Map<String,Object>> orderHistory(@PathVariable long id,Authentication auth) {
        long actor=userId(auth);requireOrderParty(id,actor);return jdbc.queryForList("select from_status \"fromStatus\",to_status \"toStatus\",changed_at \"changedAt\",reason from order_status_history where order_id=? order by changed_at,id",id);
    }
    @PostMapping("/orders/{id}/cancel") @Transactional Map<String,Object> cancelOrder(@PathVariable long id,Authentication auth) {
        long actor=userId(auth);Map<String,Object> o=orderRowForUpdate(id);String role=requireOrderParty(o,actor);
        if(!List.of("CONFIRMED","TRANSPORT_PENDING").contains(o.get("status")))throw conflict("Order can no longer be cancelled before pickup");
        jdbc.update("insert into order_cancel_consents(order_id,party_role,consented_by_user_id) values (?,?,?) on conflict(order_id,party_role) do nothing",id,role,actor);
        int consents=jdbc.queryForObject("select count(*) from order_cancel_consents where order_id=?",Integer.class,id);
        if(consents<2)return Map.of("id",id,"status",o.get("status"),"cancellationPending",true);
        long listing=((Number)o.get("listingId")).longValue();jdbc.queryForObject("select id from produce_listings where id=? for update",Long.class,listing);
        BigDecimal quantity=(BigDecimal)o.get("quantity");
        jdbc.update("update produce_listings set committed_quantity=committed_quantity-?,available_quantity=available_quantity+case when status not in ('CLOSED','EXPIRED') and (sale_by_date is null or sale_by_date>=current_date) then ? else 0 end,unavailable_quantity=unavailable_quantity+case when status in ('CLOSED','EXPIRED') or (sale_by_date is not null and sale_by_date<current_date) then ? else 0 end,status=case when status in ('CLOSED','EXPIRED') then status when sale_by_date is not null and sale_by_date<current_date then 'EXPIRED' when available_quantity+? > 0 then 'PARTIALLY_SOLD' else 'SOLD_OUT' end,updated_at=now(),version=version+1 where id=?",quantity,quantity,quantity,quantity,listing);
        jdbc.update("update orders set status='CANCELLED',version=version+1 where id=? and status in ('CONFIRMED','TRANSPORT_PENDING')",id);
        jdbc.update("insert into order_status_history(order_id,from_status,to_status,changed_by_user_id,reason) values (?,?,'CANCELLED',?,'Mutual pre-pickup consent')",id,o.get("status"),actor);
        List<Long> pendingShipments=jdbc.queryForList("select id from shipments where order_id=? and status='PENDING' for update",Long.class,id);
        jdbc.update("update transport_assignments set status='CANCELLED',updated_at=now(),version=version+1 where order_id=? and status='PROPOSED'",id);
        for(Long shipmentId:pendingShipments){
            int updated=jdbc.update("update shipments set status='CANCELLED',cancelled_at=now(),tracking_ended_at=now(),updated_at=now(),version=version+1 where id=? and status='PENDING'",shipmentId);
            if(updated==1)jdbc.update("insert into shipment_status_history(shipment_id,from_status,to_status,changed_by_user_id,reason) values (?,'PENDING','CANCELLED',?,'Order cancelled by mutual consent')",shipmentId,actor);
            jdbc.update("update otp_challenges set status='EXPIRED',version=version+1 where shipment_id=? and status='ACTIVE'",shipmentId);
        }
        return Map.of("id",id,"status","CANCELLED","cancellationPending",false);
    }

    @Scheduled(fixedDelayString="${agriconnentor.reservations.expiry-scan-ms:60000}") @Transactional
    public void expireReservations() {
        List<Map<String,Object>> due=jdbc.queryForList("select r.id,r.offer_id \"offerId\",r.listing_id \"listingId\",r.quantity,r.status,r.expires_at \"expiresAt\",r.allocation_approval \"allocationApproval\",o.buyer_id \"buyerId\",l.seller_id \"sellerId\" from inventory_reservations r join offers o on o.id=r.offer_id join produce_listings l on l.id=r.listing_id where r.status='ACTIVE' and r.expires_at<=now() order by r.id for update of r skip locked");
        for(Map<String,Object> r:due){releaseLocked(r,"EXPIRED");jdbc.update("update offers set status='EXPIRED',updated_at=now(),version=version+1 where id=? and status in ('RESERVED','ACCEPTED_FOR_AGREEMENT')",r.get("offerId"));jdbc.update("update agreements set status='EXPIRED',updated_at=now(),version=version+1 where offer_id=? and status in ('DRAFT','AWAITING_CONFIRMATION')",r.get("offerId"));}
    }

    private Map<String,Object> allocationDecision(long id,Authentication auth,String decision) {
        long actor=userId(auth);Map<String,Object> r=reservationForUpdate(id);if(((Number)r.get("buyerId")).longValue()!=actor)throw forbidden();
        if(!"ACTIVE".equals(r.get("status")) || !"PENDING_BUYER".equals(r.get("allocationApproval")))throw conflict("Allocation is not awaiting approval");
        jdbc.update("update inventory_reservations set allocation_approval=?,version=version+1 where id=?",decision,id);return Map.of("id",id,"allocationApproval",decision,"status","ACTIVE");
    }
    private boolean releaseLocked(Map<String,Object> r,String terminal) {
        if(!"ACTIVE".equals(r.get("status")))return false;
        long listing=((Number)r.get("listingId")).longValue();jdbc.queryForObject("select id from produce_listings where id=? for update",Long.class,listing);
        BigDecimal quantity=(BigDecimal)r.get("quantity");
        jdbc.update("update produce_listings set reserved_quantity=reserved_quantity-?,available_quantity=available_quantity+?,status=case when status in ('CLOSED','EXPIRED','PAUSED') then status when sale_by_date is not null and sale_by_date<current_date then 'EXPIRED' when available_quantity+?>0 and committed_quantity>0 then 'PARTIALLY_SOLD' when available_quantity+?>0 then 'PUBLISHED' else 'SOLD_OUT' end,updated_at=now(),version=version+1 where id=?",quantity,quantity,quantity,quantity,listing);
        int changed=jdbc.update("update inventory_reservations set status=?,released_at=now(),version=version+1 where id=? and status='ACTIVE'",terminal,r.get("id"));
        if(changed==1){jdbc.update("update offers set status=case when ?='EXPIRED' then 'EXPIRED' else 'SUBMITTED' end,updated_at=now(),version=version+1 where id=? and status in ('RESERVED','ACCEPTED_FOR_AGREEMENT')",terminal,r.get("offerId"));return true;}return false;
    }
    private Map<String,Object> offer(long id,long actor){Map<String,Object> row=offerRow(id);return row;}
    private Map<String,Object> offerRow(long id) {var rows=jdbc.query("select id,listing_id \"listingId\",buyer_id \"buyerId\",requested_quantity \"requestedQuantity\",offered_price \"offeredPrice\",required_delivery_date \"requiredDeliveryDate\",delivery_info \"deliveryInfo\",expires_at \"expiresAt\",status from offers where id=?",(rs,n)->map(rs),id);if(rows.isEmpty())throw notFound();return rows.getFirst();}
    private Map<String,Object> offerRowForUpdate(long id){var rows=jdbc.query("select id,listing_id \"listingId\",buyer_id \"buyerId\",requested_quantity \"requestedQuantity\",offered_price \"offeredPrice\",required_delivery_date \"requiredDeliveryDate\",delivery_info \"deliveryInfo\",expires_at \"expiresAt\",status from offers where id=? for update",(rs,n)->map(rs),id);if(rows.isEmpty())throw notFound();return rows.getFirst();}
    private Map<String,Object> reservationForUpdate(long id){var rows=jdbc.query("select r.id,r.offer_id \"offerId\",r.listing_id \"listingId\",r.quantity,r.allocation_approval \"allocationApproval\",r.status,r.expires_at \"expiresAt\",o.buyer_id \"buyerId\",l.seller_id \"sellerId\" from inventory_reservations r join offers o on o.id=r.offer_id join produce_listings l on l.id=r.listing_id where r.id=? for update of r",(rs,n)->map(rs),id);if(rows.isEmpty())throw notFound();return rows.getFirst();}
    private Map<String,Object> reservationForAgreement(long agreement){var rows=jdbc.query("select r.id,r.offer_id \"offerId\",r.listing_id \"listingId\",r.quantity,r.allocation_approval \"allocationApproval\",r.status,r.expires_at \"expiresAt\",o.buyer_id \"buyerId\",l.seller_id \"sellerId\" from inventory_reservations r join agreements a on a.offer_id=r.offer_id join offers o on o.id=r.offer_id join produce_listings l on l.id=r.listing_id where a.id=? and r.status in ('ACTIVE','CONSUMED') for update of r",(rs,n)->map(rs),agreement);if(rows.isEmpty())throw conflict("Reservation not found");return rows.getFirst();}
    private Map<String,Object> agreement(long id,long actor){Map<String,Object>a=agreementRow(id);requireParty(a,actor);Map<String,Object> result=new java.util.LinkedHashMap<>(a);result.put("confirmations",jdbc.queryForList("select party_role \"partyRole\",agreement_version \"agreementVersion\",confirmed_at \"confirmedAt\" from agreement_confirmations where agreement_id=? order by party_role",id));result.put("sellerContact",contact(((Number)a.get("sellerId")).longValue()));result.put("buyerContact",contact(((Number)a.get("buyerId")).longValue()));return result;}
    private Map<String,Object> agreementRow(long id){var rows=jdbc.query("select a.id,a.offer_id \"offerId\",a.listing_id \"listingId\",l.title \"listingTitle\",c.name commodity,a.seller_id \"sellerId\",a.buyer_id \"buyerId\",a.status,a.negotiated_quantity \"negotiatedQuantity\",a.negotiated_unit_price \"negotiatedUnitPrice\",a.unit,a.delivery_date \"deliveryDate\",a.delivery_address \"deliveryAddress\",a.destination_state \"destinationState\",a.destination_district \"destinationDistrict\",a.terms_notes \"termsNotes\",a.agreement_version \"agreementVersion\",a.version from agreements a join produce_listings l on l.id=a.listing_id join commodities c on c.id=l.commodity_id where a.id=?",(rs,n)->map(rs),id);if(rows.isEmpty())throw notFound();return rows.getFirst();}
    private Map<String,Object> agreementRowForUpdate(long id){var rows=jdbc.query("select id,offer_id \"offerId\",listing_id \"listingId\",seller_id \"sellerId\",buyer_id \"buyerId\",status,negotiated_quantity \"negotiatedQuantity\",negotiated_unit_price \"negotiatedUnitPrice\",unit,delivery_date \"deliveryDate\",delivery_address \"deliveryAddress\",destination_state \"destinationState\",destination_district \"destinationDistrict\",terms_notes \"termsNotes\",agreement_version \"agreementVersion\",version from agreements where id=? for update",(rs,n)->map(rs),id);if(rows.isEmpty())throw notFound();return rows.getFirst();}
    private void revise(long id,int version,BigDecimal quantity,BigDecimal price,String unit,LocalDate date,String address,String destinationState,String destinationDistrict,String notes,long actor){jdbc.update("insert into agreement_revisions(agreement_id,agreement_version,negotiated_quantity,negotiated_unit_price,unit,delivery_date,delivery_address,destination_state,destination_district,terms_notes,revised_by_user_id) values (?,?,?,?,?,?,?,?,?,?,?)",id,version,quantity,price,unit,date,address,destinationState,destinationDistrict,notes,actor);}
    private Map<String,Object> orderForAgreement(long agreement,long actor){Long id=jdbc.query("select id from orders where agreement_id=?",(rs,n)->rs.getLong(1),agreement).stream().findFirst().orElseThrow(()->conflict("Confirmed agreement has no order"));return order(id,actor);}
    private Map<String,Object> order(long id,long actor){Map<String,Object> o=orderRow(id);requireOrderParty(o,actor);Map<String,Object> result=new java.util.LinkedHashMap<>(o);result.put("history",jdbc.queryForList("select from_status \"fromStatus\",to_status \"toStatus\",changed_at \"changedAt\",reason from order_status_history where order_id=? order by changed_at,id",id));result.put("sellerContact",contact(((Number)o.get("sellerId")).longValue()));result.put("buyerContact",contact(((Number)o.get("buyerId")).longValue()));return result;}
    private Map<String,Object> orderRow(long id){var rows=jdbc.query("select o.id,o.order_number \"orderNumber\",o.agreement_id \"agreementId\",o.listing_id \"listingId\",l.title \"listingTitle\",c.name commodity,o.seller_id \"sellerId\",o.buyer_id \"buyerId\",o.quantity,o.unit_price \"unitPrice\",o.total_amount \"produceAmount\",o.unit,o.delivery_date \"deliveryDate\",o.delivery_address \"deliveryAddress\",o.destination_state \"destinationState\",o.destination_district \"destinationDistrict\",l.pickup_address \"pickupAddress\",l.pickup_state \"pickupState\",l.pickup_district \"pickupDistrict\",l.pickup_latitude \"pickupLatitude\",l.pickup_longitude \"pickupLongitude\",o.transport_charge \"transportCharge\",o.status,o.confirmed_at \"confirmedAt\",o.version from orders o join produce_listings l on l.id=o.listing_id join commodities c on c.id=l.commodity_id where o.id=?",(rs,n)->map(rs),id);if(rows.isEmpty())throw notFound();return rows.getFirst();}
    private Map<String,Object> orderRowForUpdate(long id){var rows=jdbc.query("select id,order_number \"orderNumber\",agreement_id \"agreementId\",listing_id \"listingId\",seller_id \"sellerId\",buyer_id \"buyerId\",quantity,unit_price \"unitPrice\",total_amount \"produceAmount\",unit,delivery_date \"deliveryDate\",delivery_address \"deliveryAddress\",destination_state \"destinationState\",destination_district \"destinationDistrict\",transport_charge \"transportCharge\",status,confirmed_at \"confirmedAt\",version from orders where id=? for update",(rs,n)->map(rs),id);if(rows.isEmpty())throw notFound();return rows.getFirst();}
    private String requireOrderParty(long id,long actor){return requireOrderParty(orderRow(id),actor);}
    private String requireOrderParty(Map<String,Object> o,long actor){if(actor==((Number)o.get("sellerId")).longValue())return "SELLER";if(actor==((Number)o.get("buyerId")).longValue())return "BUYER";throw forbidden();}
    private String requireParty(Map<String,Object>a,long actor){if(actor==((Number)a.get("sellerId")).longValue())return "SELLER";if(actor==((Number)a.get("buyerId")).longValue())return "BUYER";throw forbidden();}
    private static boolean isFuture(Object value){java.time.Instant instant=value instanceof java.sql.Timestamp timestamp?timestamp.toInstant():value instanceof java.time.OffsetDateTime offset?offset.toInstant():null;return instant!=null&&instant.isAfter(java.time.Instant.now());}
    private void requireAgreementParty(long id,long actor){requireParty(agreementRow(id),actor);}
    private long requireSellerListing(long listing,long actor){Long seller=jdbc.query("select seller_id from produce_listings where id=?",(rs,n)->rs.getLong(1),listing).stream().findFirst().orElseThrow(TradingController::notFound);if(seller!=actor)throw forbidden();return seller;}
    private long sellerId(long listing){return jdbc.queryForObject("select seller_id from produce_listings where id=?",Long.class,listing);}
    private long userId(Authentication auth){return jdbc.queryForObject("select id from users where email=?",Long.class,auth.getName());}
    private Map<String,Object> contact(long id){return jdbc.queryForMap("select full_name \"fullName\",phone from users where id=?",id);}
    private Map<String,Object> map(java.sql.ResultSet rs)throws java.sql.SQLException{var m=new java.util.LinkedHashMap<String,Object>();var md=rs.getMetaData();for(int i=1;i<=md.getColumnCount();i++)m.put(md.getColumnLabel(i),rs.getObject(i));return m;}
    private static String blank(String v){return v==null||v.isBlank()?null:v.trim();}
    private static Destination destination(String state,String district){String cleanState=blank(state),cleanDistrict=blank(district);if((cleanState==null)!=(cleanDistrict==null))throw bad("Destination state and district must be provided together");return new Destination(cleanState,cleanDistrict);}
    private record BuyerDeliveryDefaults(String deliveryAddress,String state,String district) {}
    private BuyerDeliveryDefaults defaultBuyerDelivery(long buyerId,String fallbackAddress){
        List<Map<String,Object>> profiles=jdbc.queryForList("select address_line,state,district from user_profiles where user_id=?",buyerId);
        if(profiles.isEmpty())return new BuyerDeliveryDefaults(fallbackAddress,null,null);
        Map<String,Object> profile=profiles.getFirst();
        String addressLine=blank((String)profile.get("address_line"));
        String state=blank((String)profile.get("state")),district=blank((String)profile.get("district"));
        String deliveryAddress=addressLine!=null?addressLine:(district!=null&&state!=null?district+", "+state:fallbackAddress);
        return state!=null && district!=null ? new BuyerDeliveryDefaults(deliveryAddress,state,district) : new BuyerDeliveryDefaults(deliveryAddress,null,null);
    }
    private static ResponseStatusException bad(String m){return new ResponseStatusException(HttpStatus.BAD_REQUEST,m);}
    private static ResponseStatusException conflict(String m){return new ResponseStatusException(HttpStatus.CONFLICT,m);}
    private static ResponseStatusException forbidden(){return new ResponseStatusException(HttpStatus.FORBIDDEN,"OWNERSHIP_DENIED");}
    private static ResponseStatusException notFound(){return new ResponseStatusException(HttpStatus.NOT_FOUND,"Record not found");}
}
