# Regras do R8 para o build de release.

# Métodos chamados pelo JavaScript do WebView (window.GymWellness, GymPlan, GymBackup,
# GymScreen, GymReminders, GymWidgets): o nome e a anotação precisam sobreviver ao R8.
-keepattributes RuntimeVisibleAnnotations,AnnotationDefault
-keepclassmembers class com.gymorganizer.app.** {
    @android.webkit.JavascriptInterface public *;
}

# Mantém número de linha nos relatórios de falha (o mapping.txt vai junto para a Play).
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
