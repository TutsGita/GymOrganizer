package com.gymorganizer.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** Só o que não usa org.json (que no JUnit puro é um stub). A validação de clean() precisa de teste no aparelho. */
public final class PlanFileTest {
    @Test
    public void nomeDeArquivoSeguro() {
        assertEquals("Peito e Triceps.gymplan.json", PlanFile.filename("Peito e Triceps"));
        assertEquals("Ficha.gymplan.json", PlanFile.filename(null));
        assertEquals("Ficha.gymplan.json", PlanFile.filename("   "));
        assertEquals("Ficha.gymplan.json", PlanFile.filename("///***"));
    }

    @Test
    public void nomeNaoSobeDePastaNemComecaComPonto() {
        String name = PlanFile.filename("../../etc/passwd");
        assertFalse(name.contains("/"));
        assertFalse(name.contains(".."));
        assertFalse(name.startsWith("."));
        assertTrue(name.endsWith(".gymplan.json"));
    }

    @Test
    public void nomeLongoEhCortado() {
        String name = PlanFile.filename("a".repeat(200));
        assertEquals(60 + ".gymplan.json".length(), name.length());
    }

    @Test
    public void mantemAcentos() {
        assertEquals("Costas e Bíceps.gymplan.json", PlanFile.filename("Costas e Bíceps"));
    }
}
