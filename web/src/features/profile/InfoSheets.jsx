// Textos curtos das folhas "Privacidade" e "Relógio e Health Connect" do Perfil.
// Fonte: docs/privacidade.md (mantenha os dois em sintonia).

export const PRIVACY = {
  title: "Privacidade",
  lead: "O Gym Organizer funciona sem internet. Treinos, peso, água, alimentação, sono e lembretes ficam só no seu aparelho.",
  items: [
    ["Sem coleta", "Não há conta, anúncios, análise de uso nem rastreamento. Seus registros não vão para nenhum servidor."],
    ["Internet só quando você pede", "Só na busca de alimentos (tabela TACO ou Open Food Facts). Vai apenas o termo buscado, sem nome, perfil ou dados de saúde. Links de vídeo e de versão nova abrem no navegador."],
    ["Permissões", "Notificações para água, remédios, suplementos e descanso entre séries. Vibrar, ao concluir uma série e no fim do descanso. Bluetooth só para a balança. Health Connect (Android 14+) só se você ligar, e só para ler sono, passos, peso e FC em repouso."],
    ["Backup", "Você exporta o arquivo para onde quiser. O backup automático do Android pode guardar uma cópia na sua conta Google."],
    ["Saúde", "Estimativas, dicas e lembretes não substituem orientação de médico, nutricionista ou educador físico. O app não indica doses de medicamentos."]
  ],
  foot: "Para apagar tudo, desinstale o app. Política completa em github.com/TutsGita/GymOrganizer."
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
