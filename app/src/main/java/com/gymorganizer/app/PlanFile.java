package com.gymorganizer.app;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.util.regex.Pattern;

/**
 * Arquivo de ficha compartilhada (.gymplan.json). Formato:
 * {"type":"gym-organizer-plan","format":1,"plans":[{name, note?, exercises:[{id, name?, sets, reps, repsMin?,
 * repsMax?, weight?, rest?, group?, note?}]}], "program"?:{name, mode}}.
 * O conteúdo vem de fora (outro app ou outra pessoa): a validação reconstrói um JSON novo só com os campos
 * esperados, com tipos e limites conferidos. Nada do arquivo é executado nem vira caminho ou Intent.
 */
final class PlanFile {
    static final String TYPE = "gym-organizer-plan";
    static final int FORMAT = 1;
    static final int MAX_BYTES = 256_000;
    private static final int MAX_PLANS = 14;
    private static final int MAX_EXERCISES = 60;
    private static final Pattern EXERCISE_ID = Pattern.compile("[A-Za-z0-9_().,'+-]{1,160}");
    private static final Pattern GROUP = Pattern.compile("[A-Z]");

    private PlanFile() { }

    /** Exceção com mensagem já em português para mostrar à pessoa. */
    static final class Invalid extends Exception {
        Invalid(String message) { super(message); }
    }

    private static String text(JSONObject o, String key, int max) {
        Object value = o.opt(key);
        if (!(value instanceof String)) return "";
        String clean = ((String) value).replaceAll("\\p{Cntrl}", " ").trim();
        return clean.length() > max ? clean.substring(0, max) : clean;
    }

    private static Integer integer(JSONObject o, String key, int min, int max) throws Invalid {
        Object value = o.opt(key);
        if (value == null || value == JSONObject.NULL) return null;
        if (!(value instanceof Number)) throw new Invalid("A ficha tem um número inválido.");
        double number = ((Number) value).doubleValue();
        if (Double.isNaN(number) || number < min || number > max) throw new Invalid("A ficha tem um número fora do limite.");
        return (int) Math.round(number);
    }

    private static Double decimal(JSONObject o, String key, double max) throws Invalid {
        Object value = o.opt(key);
        if (value == null || value == JSONObject.NULL) return null;
        if (!(value instanceof Number)) throw new Invalid("A ficha tem uma carga inválida.");
        double number = ((Number) value).doubleValue();
        if (Double.isNaN(number) || Double.isInfinite(number) || number < 0 || number > max) {
            throw new Invalid("A ficha tem uma carga fora do limite.");
        }
        return Math.round(number * 100) / 100.0;
    }

    private static JSONObject exercise(Object raw) throws Invalid, JSONException {
        if (!(raw instanceof JSONObject)) throw new Invalid("A ficha tem um exercício inválido.");
        JSONObject in = (JSONObject) raw;
        Object id = in.opt("id");
        if (!(id instanceof String) || !EXERCISE_ID.matcher((String) id).matches()) {
            throw new Invalid("A ficha tem um exercício sem identificação válida.");
        }
        JSONObject out = new JSONObject().put("id", id);
        String name = text(in, "name", 80);
        if (!name.isEmpty()) out.put("name", name);
        Integer sets = integer(in, "sets", 1, 20);
        Integer reps = integer(in, "reps", 1, 200);
        out.put("sets", sets == null ? 3 : sets).put("reps", reps == null ? 10 : reps);
        Integer min = integer(in, "repsMin", 1, 200), max = integer(in, "repsMax", 1, 200);
        if (min != null && max != null && min <= max) out.put("repsMin", min).put("repsMax", max);
        Double weight = decimal(in, "weight", 1000);
        if (weight != null) out.put("weight", weight);
        Integer rest = integer(in, "rest", 0, 900);
        if (rest != null) out.put("rest", rest);
        Object group = in.opt("group");
        if (group instanceof String && GROUP.matcher((String) group).matches()) out.put("group", group);
        String note = text(in, "note", 140);
        if (!note.isEmpty()) out.put("note", note);
        return out;
    }

    private static JSONObject plan(Object raw) throws Invalid, JSONException {
        if (!(raw instanceof JSONObject)) throw new Invalid("O arquivo tem uma ficha inválida.");
        JSONObject in = (JSONObject) raw;
        String name = text(in, "name", 80);
        if (name.isEmpty()) throw new Invalid("A ficha não tem nome.");
        Object list = in.opt("exercises");
        if (!(list instanceof JSONArray)) throw new Invalid("A ficha não tem exercícios.");
        JSONArray items = (JSONArray) list;
        if (items.length() == 0 || items.length() > MAX_EXERCISES) throw new Invalid("A ficha precisa ter de 1 a 60 exercícios.");
        JSONArray exercises = new JSONArray();
        for (int i = 0; i < items.length(); i++) exercises.put(exercise(items.get(i)));
        JSONObject out = new JSONObject().put("name", name).put("exercises", exercises);
        String note = text(in, "note", 500);
        if (!note.isEmpty()) out.put("note", note);
        return out;
    }

    /** Valida e devolve uma cópia limpa. Lança Invalid com a mensagem para a pessoa. */
    static JSONObject clean(String text) throws Invalid {
        if (text == null || text.isEmpty()) throw new Invalid("O arquivo está vazio.");
        if (text.length() > MAX_BYTES) throw new Invalid("O arquivo é grande demais para ser uma ficha.");
        try {
            Object parsed = new JSONTokener(text).nextValue();
            if (!(parsed instanceof JSONObject)) throw new Invalid("O arquivo não é uma ficha do Gym Organizer.");
            JSONObject in = (JSONObject) parsed;
            if (!TYPE.equals(in.opt("type"))) throw new Invalid("O arquivo não é uma ficha do Gym Organizer.");
            Object format = in.opt("format");
            if (!(format instanceof Integer) || (Integer) format < 1) throw new Invalid("Formato de ficha desconhecido.");
            if ((Integer) format > FORMAT) throw new Invalid("A ficha foi criada por uma versão mais nova do app. Atualize o Gym Organizer.");
            Object list = in.opt("plans");
            if (!(list instanceof JSONArray)) throw new Invalid("O arquivo não tem fichas.");
            JSONArray items = (JSONArray) list;
            if (items.length() == 0 || items.length() > MAX_PLANS) throw new Invalid("O arquivo precisa ter de 1 a 14 fichas.");
            JSONArray plans = new JSONArray();
            for (int i = 0; i < items.length(); i++) plans.put(plan(items.get(i)));
            JSONObject out = new JSONObject().put("type", TYPE).put("format", FORMAT).put("plans", plans);
            Object program = in.opt("program");
            if (program instanceof JSONObject) {
                JSONObject p = (JSONObject) program;
                String name = text(p, "name", 80);
                String mode = "weekly".equals(p.opt("mode")) ? "weekly" : "sequence";
                if (!name.isEmpty()) out.put("program", new JSONObject().put("name", name).put("mode", mode));
            }
            return out;
        } catch (JSONException malformed) {
            throw new Invalid("O arquivo não é um JSON válido.");
        }
    }

    /** Nome de arquivo seguro a partir do nome da ficha (letras, números, espaço, ponto, hífen). */
    static String filename(String requested) {
        String base = requested == null ? "" : requested.replaceAll("[^\\p{L}\\p{N} ._-]", " ").replaceAll("\\s+", " ")
            .replaceAll("\\.{2,}", ".").trim();
        if (base.startsWith(".")) base = base.replaceFirst("^\\.+", "");
        if (base.length() > 60) base = base.substring(0, 60).trim();
        return (base.isEmpty() ? "Ficha" : base) + ".gymplan.json";
    }
}
