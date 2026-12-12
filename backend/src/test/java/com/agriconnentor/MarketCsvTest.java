package com.agriconnentor;

import static org.junit.jupiter.api.Assertions.*;
import org.junit.jupiter.api.Test;
import com.agriconnentor.market.MarketCsv;

class MarketCsvTest {
    @Test void parsesQuotedCommasAndEscapedQuotes(){
        assertEquals(java.util.List.of("Andhra Pradesh","West, Eluru","Market \"A\""),MarketCsv.parseLine("Andhra Pradesh,\"West, Eluru\",\"Market \"\"A\"\"\""));
    }
    @Test void rejectsUnclosedQuotedFieldsAndNormalizesCommonHeaders(){
        assertThrows(IllegalArgumentException.class,()->MarketCsv.parseLine("Andhra Pradesh,\"Eluru"));
        assertEquals("minprice",MarketCsv.normalizeHeader("Min Price"));
        assertEquals("observationdate",MarketCsv.normalizeHeader("observation_date"));
    }
    @Test void normalizesOnlyAndhraPradeshAndTelanganaAliases(){
        assertEquals("Andhra Pradesh",MarketCsv.normalizeRegionalState("AP"));
        assertEquals("Andhra Pradesh",MarketCsv.normalizeRegionalState(" Andhra Pradesh State "));
        assertEquals("Telangana",MarketCsv.normalizeRegionalState("Telengana"));
        assertEquals("Telangana",MarketCsv.normalizeRegionalState("Telangana State"));
        assertEquals("Telangana",MarketCsv.normalizeRegionalState("T.S."));
        assertNull(MarketCsv.normalizeRegionalState("Karnataka"));
    }
}
