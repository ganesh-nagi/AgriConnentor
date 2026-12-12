package com.agriconnentor;

import static org.junit.jupiter.api.Assertions.*;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import com.agriconnentor.market.MarketUnits;

class MarketUnitsTest {
    @Test void convertsOriginalMarketPriceUnitsToPerKilogram(){
        assertEquals(new BigDecimal("0.010000"),MarketUnits.factorToKilograms("QUINTAL"));
        assertEquals(new BigDecimal("0.001000"),MarketUnits.factorToKilograms("tonne"));
        assertEquals(BigDecimal.ONE,MarketUnits.factorToKilograms("kg"));
        assertThrows(IllegalArgumentException.class,()->MarketUnits.factorToKilograms("BAG"));
        assertEquals(new BigDecimal("30.00"),new BigDecimal("3000.00").multiply(MarketUnits.factorToKilograms("QUINTAL")).setScale(2));
    }
}
