package com.gymorganizer.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

/** Widget "Hoje": lembretes pendentes, próximo horário e água do dia; o toque abre a rota "health". */
public final class TodayWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        manager.updateAppWidget(ids, WidgetData.todayViews(context));
    }
}
