package com.agriconnentor.market;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1")
public class PriceIntelligenceController {
    private final JdbcTemplate jdbc;
    public PriceIntelligenceController(JdbcTemplate jdbc){this.jdbc=jdbc;}

    @GetMapping("/market-prices/comparison") @Transactional Map<String,Object> comparison(@RequestParam long listingId,Authentication auth){
        Map<String,Object> listing=jdbc.queryForMap("select l.id,l.seller_id,l.commodity_id,l.variety,l.grade,l.unit,l.asking_price,l.pickup_state,l.pickup_district from produce_listings l where id=?",listingId);
        boolean owner=((Number)listing.get("seller_id")).longValue()==userId(auth);
        if(!owner&&!List.of("PUBLISHED","PARTIALLY_SOLD").contains(jdbc.queryForObject("select status from produce_listings where id=?",String.class,listingId)))throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var candidates=jdbc.query("select r.id,r.min_price_normalized,r.max_price_normalized,r.modal_price_normalized,r.observation_date,r.imported_at,r.market,r.state,r.district,r.variety,r.grade,r.normalized_unit,s.code,s.display_name,s.is_synthetic from market_price_records r join market_data_sources s on s.id=r.source_id where r.superseded_at is null and r.commodity_id=? and lower(r.variety)=lower(?) and lower(r.grade)=lower(?) and r.normalized_unit=? and lower(r.state)=lower(?) and lower(r.district)=lower(?) and r.observation_date>=current_date-3 order by s.is_synthetic asc,r.observation_date desc,r.imported_at desc limit 1",
            (rs,n)->{var m=new LinkedHashMap<String,Object>();m.put("id",rs.getLong(1));m.put("minimumPrice",rs.getBigDecimal(2));m.put("maximumPrice",rs.getBigDecimal(3));m.put("modalPrice",rs.getBigDecimal(4));m.put("observationDate",rs.getDate(5));m.put("importedAt",rs.getTimestamp(6));m.put("market",rs.getString(7));m.put("state",rs.getString(8));m.put("district",rs.getString(9));m.put("variety",rs.getString(10));m.put("grade",rs.getString(11));m.put("unit",rs.getString(12));m.put("source",Map.of("code",rs.getString(13),"displayName",rs.getString(14),"synthetic",rs.getBoolean(15)));return m;},listing.get("commodity_id"),listing.get("variety"),listing.get("grade"),listing.get("unit"),listing.get("pickup_state"),listing.get("pickup_district"));
        if(candidates.isEmpty())return Map.of("comparable",false,"stale",false,"message","No sufficiently recent market observation matches this commodity, variety, grade, unit and district.");
        Map<String,Object> ref=candidates.getFirst();BigDecimal ask=(BigDecimal)listing.get("asking_price"),modal=(BigDecimal)ref.get("modalPrice");BigDecimal difference=ask.subtract(modal).setScale(2,RoundingMode.HALF_UP);BigDecimal percent=modal.signum()==0?null:difference.multiply(BigDecimal.valueOf(100)).divide(modal,2,RoundingMode.HALF_UP);
        Long currentReference=jdbc.query("select market_price_record_id from listing_market_references where listing_id=? and is_current=true",(rs,n)->rs.getLong(1),listingId).stream().findFirst().orElse(null);
        if(currentReference==null||currentReference.longValue()!=((Number)ref.get("id")).longValue()){
            jdbc.queryForObject("select pg_advisory_xact_lock(?)",Object.class,71000000L+listingId);
            currentReference=jdbc.query("select market_price_record_id from listing_market_references where listing_id=? and is_current=true",(rs,n)->rs.getLong(1),listingId).stream().findFirst().orElse(null);
            if(currentReference==null||currentReference.longValue()!=((Number)ref.get("id")).longValue()){
                jdbc.update("update listing_market_references set is_current=false where listing_id=? and is_current=true",listingId);
                jdbc.update("insert into listing_market_references(listing_id,market_price_record_id,comparison_context,comparable) values (?,?,jsonb_build_object('commodityId',?,'variety',?,'grade',?,'unit',?,'state',?,'district',?,'observationDate',CAST(? AS date),'market',?),true)",listingId,ref.get("id"),listing.get("commodity_id"),listing.get("variety"),listing.get("grade"),listing.get("unit"),listing.get("pickup_state"),listing.get("pickup_district"),ref.get("observationDate"),ref.get("market"));
            }
        }
        var response=new LinkedHashMap<String,Object>();response.put("comparable",true);response.put("stale",false);response.put("reference",ref);response.put("farmerAskingPrice",ask);response.put("difference",difference);response.put("percentageDifference",percent);response.put("belowMarketWarning",ask.compareTo(modal)<0);response.put("suggestedAskingPrice",modal);return response;
    }

    @GetMapping("/market-prices/alerts") @PreAuthorize("hasRole('SELLER')") List<Map<String,Object>> alerts(Authentication auth){return jdbc.queryForList("select a.id,a.listing_id \"listingId\",l.title,a.previous_modal_price \"previousModalPrice\",a.new_modal_price \"newModalPrice\",a.suggested_asking_price \"suggestedAskingPrice\",a.created_at \"createdAt\",a.acknowledged_at \"acknowledgedAt\" from farmer_price_alerts a join produce_listings l on l.id=a.listing_id where a.seller_user_id=? order by a.created_at desc",userId(auth));}
    @PostMapping("/market-prices/alerts/{id}/acknowledge") @PreAuthorize("hasRole('SELLER')") Map<String,Object> acknowledge(@PathVariable long id,Authentication auth){int n=jdbc.update("update farmer_price_alerts set acknowledged_at=now() where id=? and seller_user_id=?",id,userId(auth));if(n==0)throw new ResponseStatusException(HttpStatus.NOT_FOUND);return Map.of("id",id,"acknowledged",true);}
    @PostMapping("/market-prices/alerts/{id}/apply-suggestion") @PreAuthorize("hasRole('SELLER')") @Transactional Map<String,Object> applySuggestion(@PathVariable long id,Authentication auth){
        long seller=userId(auth);var matches=jdbc.query("select a.listing_id,a.suggested_asking_price,l.asking_price,l.status from farmer_price_alerts a join produce_listings l on l.id=a.listing_id where a.id=? and a.seller_user_id=? for update of l",(rs,n)->new Object[]{rs.getLong(1),rs.getBigDecimal(2),rs.getBigDecimal(3),rs.getString(4)},id,seller);
        if(matches.isEmpty())throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        Object[] row=matches.getFirst();if(!List.of("PUBLISHED","PARTIALLY_SOLD","PAUSED").contains(row[3]))throw new ResponseStatusException(HttpStatus.CONFLICT,"Listing is not available for a price update");
        long listing=(Long)row[0];BigDecimal suggestion=(BigDecimal)row[1],previous=(BigDecimal)row[2];
        jdbc.update("update produce_listings set asking_price=?,updated_at=now(),version=version+1 where id=? and seller_id=?",suggestion,listing,seller);
        if(previous.compareTo(suggestion)!=0)jdbc.update("insert into listing_asking_price_revisions(listing_id,previous_price,new_price,revised_by_user_id,reason) values (?,?,?,?,'ALERT_SUGGESTION_APPLIED')",listing,previous,suggestion,seller);
        jdbc.update("update farmer_price_alerts set acknowledged_at=coalesce(acknowledged_at,now()) where id=?",id);
        return Map.of("id",id,"listingId",listing,"previousAskingPrice",previous,"newAskingPrice",suggestion,"updatedByFarmer",true);
    }
    @GetMapping("/notifications") List<Map<String,Object>> notifications(Authentication auth){
        return jdbc.queryForList("""
            select n.id,n.kind,n.kind "type",n.title,n.message,n.message "body",
                   n.reference_type "referenceType",n.source_event_id "referenceId",
                   case n.reference_type
                     when 'OFFER' then case when off.buyer_id = n.user_id then '/offers?offerId='||n.source_event_id when off.listing_id is not null then '/listings/'||off.listing_id||'/offers' else '/offers?offerId='||n.source_event_id end
                     when 'AGREEMENT' then '/agreements/'||n.source_event_id
                     when 'ORDER' then '/orders/'||n.source_event_id
                     when 'TRANSPORT_ASSIGNMENT' then case when sh.id is not null then '/shipments/'||sh.id else '/transport?assignmentId='||n.source_event_id end
                     when 'SHIPMENT' then '/shipments/'||n.source_event_id
                     when 'PAYMENT' then '/payments?transactionId='||n.source_event_id
                     when 'PRICE_ALERT' then '/alerts'
                     else '/notifications'
                   end "href",
                   n.created_at "createdAt",n.read_at "readAt",
                   count(*) filter(where n.read_at is null) over() "unreadCount"
            from notifications n
            left join offers off on n.reference_type='OFFER' and off.id=n.source_event_id
            left join shipments sh on n.reference_type='TRANSPORT_ASSIGNMENT' and sh.transport_assignment_id=n.source_event_id
            where n.user_id=? order by n.created_at desc limit 100
            """, userId(auth));
    }
    @GetMapping("/notifications/unread-count") Map<String,Object> unreadCount(Authentication auth){return Map.of("unreadCount",jdbc.queryForObject("select count(*) from notifications where user_id=? and read_at is null",Long.class,userId(auth)));}
    @PostMapping("/notifications/{id}/read") Map<String,Object> read(@PathVariable long id,Authentication auth){int n=jdbc.update("update notifications set read_at=coalesce(read_at,now()) where id=? and user_id=?",id,userId(auth));if(n==0)throw new ResponseStatusException(HttpStatus.NOT_FOUND);return Map.of("id",id,"read",true);}
    @PostMapping("/notifications/read-all") Map<String,Object> readAll(Authentication auth){int n=jdbc.update("update notifications set read_at=coalesce(read_at,now()) where user_id=?",userId(auth));return Map.of("updated",n);}
    private long userId(Authentication a){return jdbc.queryForObject("select id from users where email=?",Long.class,a.getName());}
}
