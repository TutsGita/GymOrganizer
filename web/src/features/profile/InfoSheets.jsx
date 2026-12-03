// Textos curtos das folhas "Privacidade" e "Relógio e Health Connect" do Perfil.
// Fontes: docs/privacidade.md e docs/smartwatch.md (mantenha os dois em sintonia).

export const PRIVACY = {
  title: "Privacidade",
  lead: "O Gym Organizer funciona sem internet. Treinos, peso, água, alimentação, sono e lembretes ficam só no seu aparelho.",
  items: [
    ["Sem coleta", "Não há conta, anúncios, análise de uso nem rastreamento. Seus registros não vão para nenhum servidor."],
    ["Internet só quando você pede", "Na busca de alimentos (tabela TACO ou Open Food Facts) e ao baixar vídeos de exercícios. Vai apenas o termo buscado ou o vídeo pedido, sem nome, perfil ou dados de saúde."],
    ["Permissões", "Notificações para água, remédios, suplementos e descanso entre séries. Bluetooth só para a balança. Health Connect (Android 14+) só se você ligar, e só para ler sono, passos, peso e FC em repouso."],
    ["Backup", "Você exporta o arquivo para onde quiser. O backup automático do Android pode guardar uma cópia na sua conta Google."],
    ["Saúde", "Estimativas, dicas e lembretes não substituem orientação de médico, nutricionista ou educador físico. O app não indica doses de medicamentos."]
  ],
  foot: "Para apagar tudo, desinstale o app. Política completa em github.com/TutsGita/GymOrganizer."
};

export const WATCH_STUDY = {
  title: "Relógio e Health Connect",
  lead: "Em estudo, ainda não disponível.",
  items: [
    ["O caminho", "Ler, só leitura, o Health Connect do Android, onde Samsung Health, Fitbit, Garmin e apps Wear OS já gravam sono, passos, frequência cardíaca e exercícios."],
    ["Como apareceria", "Resumos por dia ao abrir o app, ao lado do que você registra à mão, sem sobrescrever nada."],
    ["O que falta", "A ponte nativa e a aprovação de app de saúde na Play. Frequência cardíaca ao vivo por Bluetooth fica como extra."]
  ]
};

export function InfoSheet({ lead, items, foot }) {
  return (
    <div class="info-sheet">
      {lead && <p class="lead">{lead}</p>}
      <dl>
        {items.map(([term, text]) => (
          <div key={term}><dt>{term}</dt><dd class="muted">{text}</dd></div>
        ))}
      </dl>
      {foot && <p class="small faint">{foot}</p>}
    </div>
  );
}
