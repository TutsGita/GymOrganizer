package com.gymorganizer.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

/** Widget "Próximo treino": ficha e detalhe; o toque abre o app na rota "workout". */
public final class WorkoutWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        manager.updateAppWidget(ids, WidgetData.workoutViews(context));
    }
}
