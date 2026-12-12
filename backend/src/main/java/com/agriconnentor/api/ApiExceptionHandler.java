package com.agriconnentor.api;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.EmptyResultDataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

@RestControllerAdvice
public class ApiExceptionHandler {
    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<Map<String,Object>> validation(MethodArgumentNotValidException ex){
        List<Map<String,String>> errors=ex.getBindingResult().getFieldErrors().stream()
            .map(field->Map.of("field",field.getField(),"message","Invalid value")).toList();
        return response(HttpStatus.BAD_REQUEST,"VALIDATION_FAILED","Request validation failed",errors);
    }
    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<Map<String,Object>> status(ResponseStatusException ex){
        HttpStatus status=HttpStatus.valueOf(ex.getStatusCode().value());
        String reason=ex.getReason()==null?status.getReasonPhrase():ex.getReason();
        String code=status==HttpStatus.UNAUTHORIZED?"AUTHENTICATION_REQUIRED":reason.toUpperCase(java.util.Locale.ROOT).replaceAll("[^A-Z0-9]+","_");
        return response(status,code,reason,List.of());
    }
    @ExceptionHandler(IllegalArgumentException.class)
    ResponseEntity<Map<String,Object>> illegal(IllegalArgumentException ex){String code="INVALID_ROLE_CONFIGURATION".equals(ex.getMessage())?"INVALID_ROLE_CONFIGURATION":"VALIDATION_FAILED";return response(HttpStatus.BAD_REQUEST,code,ex.getMessage(),List.of());}
    @ExceptionHandler(EmptyResultDataAccessException.class)
    ResponseEntity<Map<String,Object>> missing(EmptyResultDataAccessException ex){return response(HttpStatus.NOT_FOUND,"RESOURCE_NOT_FOUND","The requested resource was not found",List.of());}
    @ExceptionHandler(DataAccessException.class)
    ResponseEntity<Map<String,Object>> database(DataAccessException ex){return response(HttpStatus.INTERNAL_SERVER_ERROR,"INTERNAL_ERROR","The request could not be completed",List.of());}

    private ResponseEntity<Map<String,Object>> response(HttpStatus status,String code,String detail,List<Map<String,String>> fieldErrors){
        return ResponseEntity.status(status).body(Map.of("type","https://agriconnentor.local/errors/"+code.toLowerCase(java.util.Locale.ROOT),"title",status.getReasonPhrase(),"status",status.value(),"code",code,"detail",detail,"fieldErrors",fieldErrors,"correlationId",UUID.randomUUID().toString()));
    }
}
