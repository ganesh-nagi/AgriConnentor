package com.agriconnentor.profile;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/profile/crop-preferences")
@PreAuthorize("hasRole('BUYER')")
public class CropPreferencesController {
    private final JdbcTemplate jdbc;
    public CropPreferencesController(JdbcTemplate jdbc) { this.jdbc=jdbc; }
    public record PreferenceRequest(@NotNull @Size(max=20) List<Long> commodityIds) {}

    @GetMapping
    List<Map<String,Object>> get(Authentication auth) {
        long user=userId(auth);
        return jdbc.queryForList("select c.id,c.name,c.category from buyer_crop_preferences p join commodities c on c.id=p.commodity_id where p.user_id=? order by c.name",user);
    }

    @PutMapping
    @Transactional
    List<Map<String,Object>> update(@Valid @RequestBody PreferenceRequest body,Authentication auth) {
        if(body.commodityIds().stream().distinct().count()!=body.commodityIds().size()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"DUPLICATE_CROP_PREFERENCE");
        long user=userId(auth);
        if(!body.commodityIds().isEmpty()) {
            String placeholders=String.join(",",java.util.Collections.nCopies(body.commodityIds().size(),"?"));
            Integer found=jdbc.queryForObject("select count(*) from commodities where id in ("+placeholders+")",Integer.class,body.commodityIds().toArray());
            if(found==null||found!=body.commodityIds().size()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"UNKNOWN_COMMODITY");
        }
        jdbc.update("delete from buyer_crop_preferences where user_id=?",user);
        for(Long commodityId:body.commodityIds()) jdbc.update("insert into buyer_crop_preferences(user_id,commodity_id) values (?,?)",user,commodityId);
        return get(auth);
    }

    private long userId(Authentication auth) { return jdbc.queryForObject("select id from users where email=?",Long.class,auth.getName()); }
}
