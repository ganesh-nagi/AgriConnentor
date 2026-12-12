package com.agriconnentor.listing;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1")
public class ListingController {
    private final JdbcTemplate jdbc;
    public ListingController(JdbcTemplate jdbc) { this.jdbc=jdbc; }

    public record ListingInput(@NotNull Long commodityId,@NotBlank @Size(min=5,max=160) String title,
        @NotBlank @Size(max=80) String variety,@NotBlank @Size(max=80) String grade,@Size(max=2000) String qualityNotes,
        @NotNull @DecimalMin("0.001") @Digits(integer=9,fraction=3) BigDecimal totalQuantity,
        @NotNull @DecimalMin("0.001") @Digits(integer=9,fraction=3) BigDecimal minPurchaseQuantity,
        @NotBlank @Pattern(regexp="KG|QUINTAL|TONNE|DOZEN|PIECE") String unit,
        @NotNull @DecimalMin("0.01") @Digits(integer=8,fraction=2) BigDecimal askingPrice,
        @NotNull LocalDate harvestDate,@NotNull LocalDate availableFrom,LocalDate saleByDate,
        @NotBlank @Size(max=300) String pickupAddress,@NotBlank @Size(min=2,max=80) String pickupState,
        @NotBlank @Size(min=2,max=80) String pickupDistrict,BigDecimal pickupLatitude,BigDecimal pickupLongitude) {}

    @PostMapping("/listings") @PreAuthorize("hasRole('SELLER')") @ResponseStatus(HttpStatus.CREATED) @Transactional
    Map<String,Object> create(@Valid @RequestBody ListingInput body,Authentication auth) {
        validate(body);
        Long id=jdbc.queryForObject("insert into produce_listings(seller_id,commodity_id,title,variety,grade,quality_notes,total_quantity,available_quantity,unit,min_purchase_quantity,asking_price,harvest_date,available_from,sale_by_date,pickup_address,pickup_state,pickup_district,pickup_latitude,pickup_longitude,status) values ((select id from users where email=?),?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'DRAFT') returning id",
                Long.class,auth.getName(),body.commodityId(),body.title().trim(),body.variety().trim(),body.grade().trim(),body.qualityNotes(),body.totalQuantity(),body.totalQuantity(),body.unit(),body.minPurchaseQuantity(),body.askingPrice(),body.harvestDate(),body.availableFrom(),body.saleByDate(),body.pickupAddress().trim(),body.pickupState().trim(),body.pickupDistrict().trim(),body.pickupLatitude(),body.pickupLongitude());
        return detail(id,true);
    }

    @GetMapping("/listings/mine") @PreAuthorize("hasRole('SELLER')")
    List<Map<String,Object>> mine(Authentication auth) {
        Long seller=userId(auth);
        return jdbc.query(baseSelect()+" where l.seller_id=? order by l.updated_at desc",listingMapper(),seller);
    }

    @GetMapping("/listings/{id}") Map<String,Object> listing(@PathVariable long id,Authentication auth) {
        Map<String,Object> row=detail(id,false);
        boolean owner=((Number)row.get("sellerId")).longValue()==userId(auth);
        if(!owner && !List.of("PUBLISHED","PARTIALLY_SOLD").contains(row.get("status"))) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return owner?row:publicView(row);
    }

    @PutMapping("/listings/{id}") @PreAuthorize("hasRole('SELLER')") @Transactional
    Map<String,Object> update(@PathVariable long id,@Valid @RequestBody ListingInput body,Authentication auth) {
        requireOwner(id,auth); validate(body);
        Map<String,Object> old=detail(id,true);
        jdbc.update("update produce_listings set commodity_id=?,title=?,variety=?,grade=?,quality_notes=?,total_quantity=?,available_quantity=available_quantity+(?-total_quantity),min_purchase_quantity=?,asking_price=?,harvest_date=?,available_from=?,sale_by_date=?,pickup_address=?,pickup_state=?,pickup_district=?,pickup_latitude=?,pickup_longitude=?,updated_at=now(),version=version+1 where id=?",
          body.commodityId(),body.title().trim(),body.variety().trim(),body.grade().trim(),body.qualityNotes(),body.totalQuantity(),body.totalQuantity(),body.minPurchaseQuantity(),body.askingPrice(),body.harvestDate(),body.availableFrom(),body.saleByDate(),body.pickupAddress().trim(),body.pickupState().trim(),body.pickupDistrict().trim(),body.pickupLatitude(),body.pickupLongitude(),id);
        BigDecimal previous=(BigDecimal)old.get("askingPrice");
        if(previous.compareTo(body.askingPrice())!=0) jdbc.update("insert into listing_asking_price_revisions(listing_id,previous_price,new_price,revised_by_user_id,reason) values (?,?,?,?, 'FARMER_MANUAL')",id,previous,body.askingPrice(),userId(auth));
        return detail(id,true);
    }

    @PostMapping("/listings/{id}/publish") @PreAuthorize("hasRole('SELLER')") @Transactional Map<String,Object> publish(@PathVariable long id,Authentication auth) {
        Map<String,Object> row=requireOwner(id,auth); String status=(String)row.get("status");
        if(!List.of("DRAFT","PAUSED").contains(status)) throw new ResponseStatusException(HttpStatus.CONFLICT,"INVALID_STATUS_TRANSITION");
        if(((BigDecimal)row.get("availableQuantity")).signum()<=0 || ((java.sql.Date)row.get("harvestDate")).toLocalDate().isAfter(LocalDate.now()) || ((java.sql.Date)row.get("availableFrom")).toLocalDate().isBefore(((java.sql.Date)row.get("harvestDate")).toLocalDate()) || (row.get("saleByDate")!=null && !((java.sql.Date)row.get("saleByDate")).toLocalDate().isAfter(LocalDate.now())) || row.get("pickupLatitude")==null || row.get("pickupLongitude")==null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Listing is missing publish requirements");
        jdbc.update("update produce_listings set status='PUBLISHED',updated_at=now(),version=version+1 where id=?",id); return detail(id,true);
    }
    @PostMapping("/listings/{id}/pause") @PreAuthorize("hasRole('SELLER')") @Transactional Map<String,Object> pause(@PathVariable long id,Authentication auth) { transition(id,auth,List.of("PUBLISHED","PARTIALLY_SOLD"),"PAUSED"); return detail(id,true); }
    @PostMapping("/listings/{id}/close") @PreAuthorize("hasRole('SELLER')") @Transactional Map<String,Object> close(@PathVariable long id,Authentication auth) { transition(id,auth,List.of("DRAFT","PUBLISHED","PARTIALLY_SOLD","PAUSED"),"CLOSED"); return detail(id,true); }

    @GetMapping("/marketplace") List<Map<String,Object>> marketplace(@RequestParam(required=false) Long commodityId,@RequestParam(required=false) String state,
        @RequestParam(required=false) String district,@RequestParam(required=false) String grade,@RequestParam(required=false) BigDecimal minPrice,
        @RequestParam(required=false) BigDecimal maxPrice,@RequestParam(required=false) BigDecimal minQuantity,
        @RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="20") int size,@RequestParam(defaultValue="newest") String sort,Authentication auth) {
        int bounded=Math.clamp(size,1,100); int p=Math.max(0,page);
        String order=switch(sort){case "priceAsc"->"l.asking_price asc";case "priceDesc"->"l.asking_price desc";case "availability"->"l.available_from asc";default->"l.created_at desc";};
        StringBuilder sql=new StringBuilder(baseSelect()+" where l.status in ('PUBLISHED','PARTIALLY_SOLD') and l.available_quantity>0 and (l.sale_by_date is null or l.sale_by_date>=current_date) and l.seller_id<>(select id from users where email=?)");
        var args=new java.util.ArrayList<Object>(); args.add(auth.getName());
        if(commodityId!=null){sql.append(" and l.commodity_id=?");args.add(commodityId);} if(state!=null&&!state.isBlank()){sql.append(" and l.pickup_state ilike ?");args.add(state.trim());}
        if(district!=null&&!district.isBlank()){sql.append(" and l.pickup_district ilike ?");args.add(district.trim());} if(grade!=null&&!grade.isBlank()){sql.append(" and l.grade ilike ?");args.add(grade.trim());}
        if(minPrice!=null){sql.append(" and l.asking_price>=?");args.add(minPrice);} if(maxPrice!=null){sql.append(" and l.asking_price<=?");args.add(maxPrice);} if(minQuantity!=null){sql.append(" and l.available_quantity>=?");args.add(minQuantity);}
        sql.append(" order by ").append(order).append(" limit ? offset ?");args.add(bounded);args.add((long)p*bounded);
        return jdbc.query(sql.toString(),listingMapper(),args.toArray()).stream().map(this::publicView).toList();
    }
    @GetMapping("/marketplace/{id}") Map<String,Object> marketDetail(@PathVariable long id,Authentication auth){
        Map<String,Object> row=detail(id,false); if(!List.of("PUBLISHED","PARTIALLY_SOLD").contains(row.get("status")) || ((BigDecimal)row.get("availableQuantity")).signum()<=0) throw new ResponseStatusException(HttpStatus.NOT_FOUND); if(((Number)row.get("sellerId")).longValue()==userId(auth)) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"SELF_TRADING_FORBIDDEN"); return publicView(row);
    }

    private void validate(ListingInput b){
        if(b.totalQuantity().compareTo(new BigDecimal("1000000"))>0||b.minPurchaseQuantity().compareTo(b.totalQuantity())>0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid listing quantity");
        if(b.harvestDate().isAfter(LocalDate.now())||b.availableFrom().isBefore(b.harvestDate())||(b.saleByDate()!=null&&b.saleByDate().isBefore(b.availableFrom()))) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid listing dates");
        if((b.pickupLatitude()==null)!=(b.pickupLongitude()==null)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Pickup coordinates must be supplied together");
        if(b.pickupLatitude()!=null&&(b.pickupLatitude().compareTo(BigDecimal.valueOf(-90))<0||b.pickupLatitude().compareTo(BigDecimal.valueOf(90))>0||b.pickupLongitude().compareTo(BigDecimal.valueOf(-180))<0||b.pickupLongitude().compareTo(BigDecimal.valueOf(180))>0)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid pickup coordinates");
        if(jdbc.queryForObject("select count(*) from commodities where id=?",Integer.class,b.commodityId())==0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Unknown commodity");
    }
    private void transition(long id,Authentication auth,List<String> from,String to){Map<String,Object> row=requireOwner(id,auth);if(!from.contains(row.get("status")))throw new ResponseStatusException(HttpStatus.CONFLICT,"INVALID_STATUS_TRANSITION");jdbc.update("update produce_listings set status=?,updated_at=now(),version=version+1 where id=?",to,id);}
    private Map<String,Object> requireOwner(long id,Authentication auth){Map<String,Object> row=detail(id,true);if(((Number)row.get("sellerId")).longValue()!=userId(auth))throw new ResponseStatusException(HttpStatus.FORBIDDEN,"OWNERSHIP_DENIED");return row;}
    private long userId(Authentication a){return jdbc.queryForObject("select id from users where email=?",Long.class,a.getName());}
    private Map<String,Object> detail(long id,boolean allowAny){return jdbc.queryForObject(baseSelect()+" where l.id=?",listingMapper(),id);}
    private org.springframework.jdbc.core.RowMapper<Map<String,Object>> listingMapper(){return (rs,n)->{
        var m=new java.util.LinkedHashMap<String,Object>();m.put("id",rs.getLong("id"));m.put("sellerId",rs.getLong("seller_id"));m.put("sellerName",rs.getString("seller_name"));m.put("commodityId",rs.getLong("commodity_id"));m.put("commodity",rs.getString("commodity"));m.put("title",rs.getString("title"));m.put("variety",rs.getString("variety"));m.put("grade",rs.getString("grade"));m.put("qualityNotes",rs.getString("quality_notes"));m.put("totalQuantity",rs.getBigDecimal("total_quantity"));m.put("availableQuantity",rs.getBigDecimal("available_quantity"));m.put("unit",rs.getString("unit"));m.put("minPurchaseQuantity",rs.getBigDecimal("min_purchase_quantity"));m.put("askingPrice",rs.getBigDecimal("asking_price"));m.put("harvestDate",rs.getDate("harvest_date"));m.put("availableFrom",rs.getDate("available_from"));m.put("saleByDate",rs.getDate("sale_by_date"));m.put("status",rs.getString("status"));m.put("pickupAddress",rs.getString("pickup_address"));m.put("pickupState",rs.getString("pickup_state"));m.put("pickupDistrict",rs.getString("pickup_district"));m.put("pickupLatitude",rs.getBigDecimal("pickup_latitude"));m.put("pickupLongitude",rs.getBigDecimal("pickup_longitude"));m.put("state",rs.getString("pickup_state"));m.put("district",rs.getString("pickup_district"));return m;};}
    private String baseSelect(){return "select l.*,u.full_name seller_name,c.name commodity,p.state,p.district from produce_listings l join users u on u.id=l.seller_id join commodities c on c.id=l.commodity_id join user_profiles p on p.user_id=u.id";}
    private Map<String,Object> publicView(Map<String,Object> row){var safe=new java.util.LinkedHashMap<>(row);safe.remove("sellerId");safe.remove("pickupAddress");safe.remove("pickupLatitude");safe.remove("pickupLongitude");safe.remove("totalQuantity");return safe;}
}
