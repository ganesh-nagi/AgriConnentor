package com.agriconnentor.market;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1")
public class MarketDataController {
    private final JdbcTemplate jdbc;
    public MarketDataController(JdbcTemplate jdbc){this.jdbc=jdbc;}

    @GetMapping("/commodities") List<Map<String,Object>> commodities(){return jdbc.queryForList("select id,name,default_unit as \"defaultUnit\",category from commodities order by name");}

    @GetMapping("/market-prices") List<Map<String,Object>> prices(@RequestParam(required=false) Long commodityId,@RequestParam(required=false) String state,
       @RequestParam(required=false) String district,@RequestParam(required=false) String market,@RequestParam(required=false) String variety,
       @RequestParam(required=false) String grade,@RequestParam(required=false) LocalDate observationDate,@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="20") int size){
        int p=Math.max(0,page),s=Math.clamp(size,1,100);StringBuilder q=new StringBuilder(priceSelect()+" where r.superseded_at is null");var a=new ArrayList<Object>();
        if(commodityId!=null){q.append(" and r.commodity_id=?");a.add(commodityId);} if(state!=null&&!state.isBlank()){q.append(" and r.state ilike ?");a.add(state.trim());}else{q.append(" and r.state in ('Andhra Pradesh','Telangana')");}
        if(district!=null&&!district.isBlank()){q.append(" and r.district ilike ?");a.add(district.trim());} if(market!=null&&!market.isBlank()){q.append(" and r.market ilike ?");a.add(market.trim());}
        if(variety!=null&&!variety.isBlank()){q.append(" and r.variety ilike ?");a.add(variety.trim());} if(grade!=null&&!grade.isBlank()){q.append(" and r.grade ilike ?");a.add(grade.trim());} if(observationDate!=null){q.append(" and r.observation_date=?");a.add(observationDate);}
        q.append(" order by observation_date desc,r.id desc limit ? offset ?");a.add(s);a.add((long)p*s);return jdbc.queryForList(q.toString(),a.toArray());
    }

    @GetMapping("/market-prices/history") List<Map<String,Object>> history(@RequestParam long commodityId,@RequestParam String state,@RequestParam String district){
        return jdbc.queryForList(priceSelect()+" where r.superseded_at is null and r.commodity_id=? and r.state ilike ? and r.district ilike ? and r.observation_date>=current_date-interval '365 days' order by r.observation_date asc limit 365",commodityId,state,district);
    }

    @PostMapping(value="/admin/market-data/imports/csv",consumes="multipart/form-data") @PreAuthorize("hasRole('ADMIN')") @Transactional
    Map<String,Object> importCsv(@RequestPart("file") MultipartFile file,Authentication auth){
        if(file.isEmpty()||file.getSize()>10_000_000)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"CSV must be between 1 byte and 10 MB");
        Long source=source("CSV_UPLOAD"),actor=jdbc.queryForObject("select id from users where email=?",Long.class,auth.getName());
        long importId=jdbc.queryForObject("insert into market_data_imports(source_id,triggered_by_user_id,status) values (?,?,'RUNNING') returning id",Long.class,source,actor);
        int fetched=0,accepted=0,rejected=0,skipped=0,duplicates=0,nonRegional=0;String[] lines;
        try{lines=new String(file.getBytes(),java.nio.charset.StandardCharsets.UTF_8).replace("\uFEFF","").split("\\R");}catch(java.io.IOException ex){throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"CSV could not be read");}
        if(lines.length<2)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"CSV requires a header and at least one row");
        String[] headers;try{headers=MarketCsv.parseLine(lines[0]).stream().map(MarketCsv::normalizeHeader).toArray(String[]::new);}catch(IllegalArgumentException ex){throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"CSV header is malformed");}
        Set<String> required=Set.of("state","district","market","commodity","variety","grade","minprice","maxprice","modalprice","unit","observationdate");
        Set<String> found=new HashSet<>(Arrays.asList(headers));if(!found.containsAll(required))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"CSV header is missing required columns");
        for(int i=1;i<lines.length;i++){if(lines[i].isBlank())continue;fetched++;try{List<String> cells=MarketCsv.parseLine(lines[i]);if(cells.size()!=headers.length)throw new IllegalArgumentException("Column count does not match header");Map<String,String> r=new HashMap<>();for(int j=0;j<headers.length;j++)r.put(headers[j],cells.get(j).trim());String normalizedState=MarketCsv.normalizeRegionalState(required(r,"state"));if(normalizedState==null){skipped++;nonRegional++;continue;}r.put("state",normalizedState);if(acceptRow(importId,source,r))accepted++;else{skipped++;duplicates++;}}catch(Exception e){rejected++;jdbc.update("insert into market_data_import_errors(import_id,row_reference,error_message) values (?,?,?)",importId,"line "+(i+1),safe(e.getMessage()));}}
        jdbc.update("update market_data_imports set finished_at=now(),status=?,rows_fetched=?,rows_accepted=?,rows_rejected=? where id=?",rejected==0?"COMPLETED":"COMPLETED_WITH_ERRORS",fetched,accepted,rejected,importId);
        return Map.of("id",importId,"source","CSV_UPLOAD","rowsFetched",fetched,"rowsAccepted",accepted,"rowsImported",accepted,"rowsSkipped",skipped,"rowsDuplicate",duplicates,"rowsNonRegional",nonRegional,"rowsRejected",rejected,"rowsInvalid",rejected);
    }

    @PostMapping("/admin/market-data/demo-data") @PreAuthorize("hasRole('ADMIN')") @Transactional
    Map<String,Object> loadDemo(){
        long source=source("SYNTHETIC_DEMO");long id=jdbc.queryForObject("insert into market_data_imports(source_id,status) values (?,'RUNNING') returning id",Long.class,source);int inserted=0;
        String observation=LocalDate.now().minusDays(1).toString();
        String[][] rows={{"Tomato","Andhra Pradesh","Eluru","Eluru","Hybrid","A","2600","3400","3000",observation},{"Tomato","Andhra Pradesh","Krishna","Vijayawada","Hybrid","A","2500","3600","3100",observation},{"Chilli","Andhra Pradesh","Guntur","Guntur","Teja","A","8000","12000","10000",observation}};
        for(String[] r:rows){Map<String,String> values=Map.ofEntries(Map.entry("state",r[1]),Map.entry("district",r[2]),Map.entry("market",r[3]),Map.entry("commodity",r[0]),Map.entry("variety",r[4]),Map.entry("grade",r[5]),Map.entry("minprice",r[6]),Map.entry("maxprice",r[7]),Map.entry("modalprice",r[8]),Map.entry("unit","QUINTAL"),Map.entry("observationdate",r[9]));if(acceptRow(id,source,values))inserted++;}
        jdbc.update("update market_data_imports set finished_at=now(),status='COMPLETED',rows_fetched=3,rows_accepted=? where id=?",inserted,id);
        return Map.of("id",id,"source","SYNTHETIC_DEMO","synthetic",true,"rowsAccepted",inserted,"label","Demonstration data — hypothetical values");
    }

    private boolean acceptRow(long importId,long source,Map<String,String> r){
        String state=required(r,"state"),district=required(r,"district"),market=required(r,"market"),commodityName=required(r,"commodity"),variety=required(r,"variety"),grade=required(r,"grade");
        Long commodity=jdbc.query("select id from commodities where lower(name)=lower(?)",(rs,n)->rs.getLong(1),commodityName).stream().findFirst().orElseThrow(()->new IllegalArgumentException("Unknown commodity: "+commodityName));
        BigDecimal min=new BigDecimal(required(r,"minprice")),max=new BigDecimal(required(r,"maxprice")),modal=new BigDecimal(required(r,"modalprice"));if(min.signum()<0||min.compareTo(modal)>0||modal.compareTo(max)>0)throw new IllegalArgumentException("Prices must satisfy 0 <= minimum <= modal <= maximum");
        String originalUnit=required(r,"unit").toUpperCase(Locale.ROOT);
        BigDecimal factor=MarketUnits.factorToKilograms(originalUnit);
        LocalDate date=LocalDate.parse(required(r,"observationdate"));if(date.isAfter(LocalDate.now().plusDays(1))||date.isBefore(LocalDate.now().minusYears(10)))throw new IllegalArgumentException("Observation date is outside the accepted range");
        var current=jdbc.query("select id,min_price_original,max_price_original,modal_price_original,modal_price_normalized from market_price_records where source_id=? and state=? and district=? and market=? and commodity_id=? and variety=? and grade=? and normalized_unit='KG' and observation_date=? and superseded_at is null",(rs,n)->new Object[]{rs.getLong(1),rs.getBigDecimal(2),rs.getBigDecimal(3),rs.getBigDecimal(4),rs.getBigDecimal(5)},source,state,district,market,commodity,variety,grade,date);
        Long revision=null,priorId=null;BigDecimal priorModal=null;
        if(!current.isEmpty()){Object[] old=current.getFirst();if(min.compareTo((BigDecimal)old[1])==0&&max.compareTo((BigDecimal)old[2])==0&&modal.compareTo((BigDecimal)old[3])==0)return false;revision=(Long)old[0];priorId=revision;priorModal=(BigDecimal)old[4];jdbc.update("update market_price_records set superseded_at=now() where id=?",revision);}
        else {var previous=jdbc.query("select id,modal_price_normalized from market_price_records where source_id=? and state=? and district=? and market=? and commodity_id=? and variety=? and grade=? and normalized_unit='KG' and observation_date<? and superseded_at is null order by observation_date desc limit 1",(rs,n)->new Object[]{rs.getLong(1),rs.getBigDecimal(2)},source,state,district,market,commodity,variety,grade,date);if(!previous.isEmpty()){priorId=(Long)previous.getFirst()[0];priorModal=(BigDecimal)previous.getFirst()[1];}}
        Long record=jdbc.queryForObject("insert into market_price_records(import_id,source_id,commodity_id,state,district,market,variety,grade,min_price_original,max_price_original,modal_price_original,original_unit,normalized_unit,normalization_factor,min_price_normalized,max_price_normalized,modal_price_normalized,observation_date,revision_of_id) values (?,?,?,?,?,?,?,?,?,?,?,?, 'KG',?,?,?,?,?,?) returning id",
            Long.class,importId,source,commodity,state,district,market,variety,grade,min,max,modal,originalUnit,factor,min.multiply(factor).setScale(2,RoundingMode.HALF_UP),max.multiply(factor).setScale(2,RoundingMode.HALF_UP),modal.multiply(factor).setScale(2,RoundingMode.HALF_UP),date,revision);
        BigDecimal newModal=modal.multiply(factor).setScale(2,RoundingMode.HALF_UP);
        if(priorId!=null&&!priorModal.equals(newModal)&&!jdbc.queryForObject("select is_synthetic from market_data_sources where id=?",Boolean.class,source)) createAlerts(record,priorId,newModal);
        return true;
    }
    private void createAlerts(Long record,Long priorId,BigDecimal newModal){
        var matches=jdbc.query("select l.id,l.seller_id,l.asking_price,p.modal_price_normalized from produce_listings l join market_price_records r on r.id=? join market_price_records p on p.id=? where l.status in ('PUBLISHED','PARTIALLY_SOLD') and l.commodity_id=r.commodity_id and lower(l.variety)=lower(r.variety) and lower(l.grade)=lower(r.grade) and l.unit=r.normalized_unit and lower(l.pickup_state)=lower(r.state) and lower(l.pickup_district)=lower(r.district)",(rs,n)->new Object[]{rs.getLong(1),rs.getLong(2),rs.getBigDecimal(3),rs.getBigDecimal(4)},record,priorId);
        for(Object[] match:matches){long listing=(Long)match[0],seller=(Long)match[1];BigDecimal ask=(BigDecimal)match[2],old=(BigDecimal)match[3];if(old==null||old.signum()<=0)continue;BigDecimal suggestion=ask.multiply(newModal).divide(old,2,RoundingMode.HALF_UP);
            Long alert=jdbc.query("insert into farmer_price_alerts(seller_user_id,listing_id,market_price_record_id,previous_modal_price,new_modal_price,suggested_asking_price) values (?,?,?,?,?,?) on conflict do nothing returning id",(rs,n)->rs.getLong(1),seller,listing,record,old,newModal,suggestion).stream().findFirst().orElse(null);
            if(alert!=null)jdbc.update("insert into notifications(user_id,kind,source_event_id,reference_type,title,message) values (?,'PRICE_ALERT',?,'PRICE_ALERT','Market reference updated','A comparable market price changed. Review your asking price; no automatic change was made.') on conflict do nothing",seller,alert);
        }
    }
    private long source(String code){return jdbc.queryForObject("select id from market_data_sources where code=?",Long.class,code);}
    private String priceSelect(){return "select r.id,r.commodity_id,c.name commodity,r.state,r.district,r.market,r.variety,r.grade,r.min_price_original \"minPriceOriginal\",r.max_price_original \"maxPriceOriginal\",r.modal_price_original \"modalPriceOriginal\",r.original_unit \"originalUnit\",r.normalized_unit \"normalizedUnit\",r.min_price_normalized \"minPrice\",r.max_price_normalized \"maxPrice\",r.modal_price_normalized \"modalPrice\",r.observation_date \"observationDate\",r.imported_at \"importedAt\",s.code \"sourceCode\",s.display_name \"sourceName\",s.is_synthetic synthetic,(r.observation_date < current_date - interval '3 days') stale from market_price_records r join commodities c on c.id=r.commodity_id join market_data_sources s on s.id=r.source_id";}
    private static String required(Map<String,String> map,String key){String v=map.get(key);if(v==null||v.isBlank())throw new IllegalArgumentException("Missing "+key);return v.trim();}
    private static String safe(String text){if(text==null||text.isBlank())return "Invalid row";return text.length()>300?text.substring(0,300):text;}
}
