export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      abastecimentos: {
        Row: {
          avg_painel: string | null
          bateria_volts: number | null
          created_at: string
          data_hora: string
          falta_painel: boolean
          foto_bomba_url: string | null
          foto_painel_url: string | null
          id: string
          litros: number | null
          observacoes: string | null
          odo_km: number | null
          parada_id?: string | null
          posto_nome: string | null
          preco_litro: number | null
          pressao_dianteiro_psi: number | null
          pressao_traseiro_psi: number | null
          sync_status: string
          tanque_cheio: boolean
          tipo_combustivel: string | null
          updated_at: string
          user_id: string
          valor_pago: number
          veiculo_id: string
          viagem_id: string | null
        }
        ComputedFields: never
        Insert: {
          avg_painel?: string | null
          bateria_volts?: number | null
          created_at?: string
          data_hora: string
          falta_painel?: boolean
          foto_bomba_url?: string | null
          foto_painel_url?: string | null
          id?: string
          litros?: number | null
          observacoes?: string | null
          odo_km?: number | null
          parada_id?: string | null
          posto_nome?: string | null
          preco_litro?: number | null
          pressao_dianteiro_psi?: number | null
          pressao_traseiro_psi?: number | null
          sync_status?: string
          tanque_cheio?: boolean
          tipo_combustivel?: string | null
          updated_at?: string
          user_id: string
          valor_pago: number
          veiculo_id: string
          viagem_id?: string | null
        }
        Update: {
          avg_painel?: string | null
          bateria_volts?: number | null
          created_at?: string
          data_hora?: string
          falta_painel?: boolean
          foto_bomba_url?: string | null
          foto_painel_url?: string | null
          id?: string
          litros?: number | null
          observacoes?: string | null
          odo_km?: number | null
          parada_id?: string | null
          posto_nome?: string | null
          preco_litro?: number | null
          pressao_dianteiro_psi?: number | null
          pressao_traseiro_psi?: number | null
          sync_status?: string
          tanque_cheio?: boolean
          tipo_combustivel?: string | null
          updated_at?: string
          user_id?: string
          valor_pago?: number
          veiculo_id?: string
          viagem_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "abastecimentos_parada_id_fkey"
            columns: ["parada_id"]
            isOneToOne: false
            referencedRelation: "paradas_viagem"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "abastecimentos_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "abastecimentos_viagem_id_fkey"
            columns: ["viagem_id"]
            isOneToOne: false
            referencedRelation: "viagens"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_conversas: {
        Row: {
          created_at: string
          id: string
          titulo: string
          updated_at: string
          user_id: string
          veiculo_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          titulo?: string
          updated_at?: string
          user_id: string
          veiculo_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          titulo?: string
          updated_at?: string
          user_id?: string
          veiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chat_conversas_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_mensagens: {
        Row: {
          conteudo: string
          conversa_id: string
          created_at: string
          ferramentas_usadas: Json | null
          id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conteudo: string
          conversa_id: string
          created_at?: string
          ferramentas_usadas?: Json | null
          id?: string
          role: string
          user_id: string
        }
        Update: {
          conteudo?: string
          conversa_id?: string
          created_at?: string
          ferramentas_usadas?: Json | null
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_mensagens_conversa_id_fkey"
            columns: ["conversa_id"]
            isOneToOne: false
            referencedRelation: "chat_conversas"
            referencedColumns: ["id"]
          },
        ]
      }
      checklists: {
        Row: {
          categoria: string
          concluido: boolean
          created_at: string
          id: string
          ordem: number
          titulo: string
          updated_at: string
          user_id: string
          veiculo_id: string
          viagem_id: string
        }
        ComputedFields: never
        Insert: {
          categoria?: string
          concluido?: boolean
          created_at?: string
          id?: string
          ordem?: number
          titulo: string
          updated_at?: string
          user_id: string
          veiculo_id: string
          viagem_id: string
        }
        Update: {
          categoria?: string
          concluido?: boolean
          created_at?: string
          id?: string
          ordem?: number
          titulo?: string
          updated_at?: string
          user_id?: string
          veiculo_id?: string
          viagem_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "checklists_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checklists_viagem_id_fkey"
            columns: ["viagem_id"]
            isOneToOne: false
            referencedRelation: "viagens"
            referencedColumns: ["id"]
          },
        ]
      }
      componentes_veiculo: {
        Row: {
          created_at: string
          data_instalacao: string
          data_remocao: string | null
          dot_codigo: string | null
          especificacao: string | null
          garantia_meses: number | null
          id: string
          marca: string
          modelo: string | null
          motivo_troca: string | null
          observacoes: string | null
          odo_instalacao: number
          odo_remocao: number | null
          posicao: string
          severo_reduz_metade: boolean
          status: string
          sulco_atual_mm: number | null
          tipo_componente: string
          updated_at: string
          user_id: string
          valor_pago: number
          veiculo_id: string
          vida_util_km: number | null
          vida_util_meses: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_instalacao: string
          data_remocao?: string | null
          dot_codigo?: string | null
          especificacao?: string | null
          garantia_meses?: number | null
          id?: string
          marca: string
          modelo?: string | null
          motivo_troca?: string | null
          observacoes?: string | null
          odo_instalacao: number
          odo_remocao?: number | null
          posicao?: string
          severo_reduz_metade?: boolean
          status?: string
          sulco_atual_mm?: number | null
          tipo_componente: string
          updated_at?: string
          user_id: string
          valor_pago?: number
          veiculo_id: string
          vida_util_km?: number | null
          vida_util_meses?: number | null
        }
        Update: {
          created_at?: string
          data_instalacao?: string
          data_remocao?: string | null
          dot_codigo?: string | null
          especificacao?: string | null
          garantia_meses?: number | null
          id?: string
          marca?: string
          modelo?: string | null
          motivo_troca?: string | null
          observacoes?: string | null
          odo_instalacao?: number
          odo_remocao?: number | null
          posicao?: string
          severo_reduz_metade?: boolean
          status?: string
          sulco_atual_mm?: number | null
          tipo_componente?: string
          updated_at?: string
          user_id?: string
          valor_pago?: number
          veiculo_id?: string
          vida_util_km?: number | null
          vida_util_meses?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "componentes_veiculo_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      documentos_veiculo: {
        Row: {
          created_at: string
          data_inicio: string | null
          data_vencimento: string | null
          entidade: string | null
          id: string
          numero_documento: string | null
          observacoes: string | null
          telefone_emergencia: string | null
          tipo: string
          titulo: string
          updated_at: string
          user_id: string
          valor: number | null
          veiculo_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_inicio?: string | null
          data_vencimento?: string | null
          entidade?: string | null
          id?: string
          numero_documento?: string | null
          observacoes?: string | null
          telefone_emergencia?: string | null
          tipo: string
          titulo: string
          updated_at?: string
          user_id: string
          valor?: number | null
          veiculo_id: string
        }
        Update: {
          created_at?: string
          data_inicio?: string | null
          data_vencimento?: string | null
          entidade?: string | null
          id?: string
          numero_documento?: string | null
          observacoes?: string | null
          telefone_emergencia?: string | null
          tipo?: string
          titulo?: string
          updated_at?: string
          user_id?: string
          valor?: number | null
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "documentos_veiculo_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      fotos_viagem: {
        Row: {
          capturada_em: string
          created_at: string
          foto_url: string
          id: string
          latitude: number | null
          legenda: string | null
          longitude: number | null
          parada_id: string | null
          user_id: string
          veiculo_id: string
          viagem_id: string
        }
        ComputedFields: never
        Insert: {
          capturada_em?: string
          created_at?: string
          foto_url: string
          id?: string
          latitude?: number | null
          legenda?: string | null
          longitude?: number | null
          parada_id?: string | null
          user_id: string
          veiculo_id: string
          viagem_id: string
        }
        Update: {
          capturada_em?: string
          created_at?: string
          foto_url?: string
          id?: string
          latitude?: number | null
          legenda?: string | null
          longitude?: number | null
          parada_id?: string | null
          user_id?: string
          veiculo_id?: string
          viagem_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fotos_viagem_parada_id_fkey"
            columns: ["parada_id"]
            isOneToOne: false
            referencedRelation: "paradas_viagem"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fotos_viagem_viagem_id_fkey"
            columns: ["viagem_id"]
            isOneToOne: false
            referencedRelation: "viagens"
            referencedColumns: ["id"]
          },
        ]
      }
      gastos_viagem: {
        Row: {
          categoria: string
          created_at: string
          data_hora: string
          descricao: string
          id: string
          observacoes: string | null
          parada_id: string | null
          updated_at: string
          user_id: string
          valor: number
          veiculo_id: string
          viagem_id: string
        }
        ComputedFields: never
        Insert: {
          categoria?: string
          created_at?: string
          data_hora?: string
          descricao: string
          id?: string
          observacoes?: string | null
          parada_id?: string | null
          updated_at?: string
          user_id: string
          valor: number
          veiculo_id: string
          viagem_id: string
        }
        Update: {
          categoria?: string
          created_at?: string
          data_hora?: string
          descricao?: string
          id?: string
          observacoes?: string | null
          parada_id?: string | null
          updated_at?: string
          user_id?: string
          valor?: number
          veiculo_id?: string
          viagem_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "gastos_viagem_viagem_id_fkey"
            columns: ["viagem_id"]
            isOneToOne: false
            referencedRelation: "viagens"
            referencedColumns: ["id"]
          },
        ]
      }
      manutencoes: {
        Row: {
          categoria: string
          comprovante_url: string | null
          created_at: string
          data_realizacao: string
          garantia_carimbada: boolean
          id: string
          marco_km: number | null
          numero_os: string | null
          observacoes: string | null
          odo_km: number
          oficina_nome: string | null
          plano_id: string | null
          tipo: string
          titulo: string
          updated_at: string
          user_id: string
          valor_total: number
          veiculo_id: string
        }
        ComputedFields: never
        Insert: {
          categoria?: string
          comprovante_url?: string | null
          created_at?: string
          data_realizacao: string
          garantia_carimbada?: boolean
          id?: string
          marco_km?: number | null
          numero_os?: string | null
          observacoes?: string | null
          odo_km: number
          oficina_nome?: string | null
          plano_id?: string | null
          tipo?: string
          titulo: string
          updated_at?: string
          user_id: string
          valor_total?: number
          veiculo_id: string
        }
        Update: {
          categoria?: string
          comprovante_url?: string | null
          created_at?: string
          data_realizacao?: string
          garantia_carimbada?: boolean
          id?: string
          marco_km?: number | null
          numero_os?: string | null
          observacoes?: string | null
          odo_km?: number
          oficina_nome?: string | null
          plano_id?: string | null
          tipo?: string
          titulo?: string
          updated_at?: string
          user_id?: string
          valor_total?: number
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "manutencoes_plano_id_fkey"
            columns: ["plano_id"]
            isOneToOne: false
            referencedRelation: "planos_manutencao"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manutencoes_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_dispatch_log: {
        Row: {
          category: string
          dedupe_key: string
          id: string
          sent_at: string
          user_id: string
          veiculo_id: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          dedupe_key: string
          id?: string
          sent_at?: string
          user_id: string
          veiculo_id?: string | null
        }
        Update: {
          category?: string
          dedupe_key?: string
          id?: string
          sent_at?: string
          user_id?: string
          veiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notification_dispatch_log_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          antecedencia_docs_dias: number
          antecedencia_km: number
          componentes_pneus: boolean
          created_at: string
          documentos_vencimentos: boolean
          fuso_horario: string
          horario_preferido: number
          manutencao_planos: boolean
          push_enabled: boolean
          rotinas_periodicas: boolean
          updated_at: string
          user_id: string
          viagens_lembretes: boolean
        }
        ComputedFields: never
        Insert: {
          antecedencia_docs_dias?: number
          antecedencia_km?: number
          componentes_pneus?: boolean
          created_at?: string
          documentos_vencimentos?: boolean
          fuso_horario?: string
          horario_preferido?: number
          manutencao_planos?: boolean
          push_enabled?: boolean
          rotinas_periodicas?: boolean
          updated_at?: string
          user_id: string
          viagens_lembretes?: boolean
        }
        Update: {
          antecedencia_docs_dias?: number
          antecedencia_km?: number
          componentes_pneus?: boolean
          created_at?: string
          documentos_vencimentos?: boolean
          fuso_horario?: string
          horario_preferido?: number
          manutencao_planos?: boolean
          push_enabled?: boolean
          rotinas_periodicas?: boolean
          updated_at?: string
          user_id?: string
          viagens_lembretes?: boolean
        }
        Relationships: []
      }
      paradas_viagem: {
        Row: {
          checkin_em: string | null
          checkin_odo_km: number | null
          compromisso_ate?: string | null
          created_at: string
          data_prevista: string | null
          dia_numero: number
          fuso_iana?: string | null
          horario_previsto: string | null
          id: string
          improvisada?: boolean | null
          janela_abre?: string | null
          janela_fecha?: string | null
          km_previsto: number | null
          latitude: number | null
          local_busca: string | null
          longitude: number | null
          observacoes: string | null
          ordem: number
          perfil_terreno?: string | null
          relato: string | null
          status_parada?: string | null
          tempo_parada_min?: number | null
          tipo: string
          tipo_vinculo?: string | null
          titulo: string
          updated_at: string
          user_id: string
          veiculo_id: string
          viagem_id: string
        }
        ComputedFields: never
        Insert: {
          checkin_em?: string | null
          checkin_odo_km?: number | null
          compromisso_ate?: string | null
          created_at?: string
          data_prevista?: string | null
          dia_numero?: number
          fuso_iana?: string | null
          horario_previsto?: string | null
          id?: string
          improvisada?: boolean | null
          janela_abre?: string | null
          janela_fecha?: string | null
          km_previsto?: number | null
          latitude?: number | null
          local_busca?: string | null
          longitude?: number | null
          observacoes?: string | null
          ordem?: number
          perfil_terreno?: string | null
          relato?: string | null
          status_parada?: string | null
          tempo_parada_min?: number | null
          tipo?: string
          tipo_vinculo?: string | null
          titulo: string
          updated_at?: string
          user_id: string
          veiculo_id: string
          viagem_id: string
        }
        Update: {
          checkin_em?: string | null
          checkin_odo_km?: number | null
          compromisso_ate?: string | null
          created_at?: string
          data_prevista?: string | null
          dia_numero?: number
          fuso_iana?: string | null
          horario_previsto?: string | null
          id?: string
          improvisada?: boolean | null
          janela_abre?: string | null
          janela_fecha?: string | null
          km_previsto?: number | null
          latitude?: number | null
          local_busca?: string | null
          longitude?: number | null
          observacoes?: string | null
          ordem?: number
          perfil_terreno?: string | null
          relato?: string | null
          status_parada?: string | null
          tempo_parada_min?: number | null
          tipo?: string
          tipo_vinculo?: string | null
          titulo?: string
          updated_at?: string
          user_id?: string
          veiculo_id?: string
          viagem_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "paradas_viagem_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "paradas_viagem_viagem_id_fkey"
            columns: ["viagem_id"]
            isOneToOne: false
            referencedRelation: "viagens"
            referencedColumns: ["id"]
          },
        ]
      }
      perfis: {
        Row: {
          apoiador_oficial: boolean
          created_at: string
          desativada_em: string | null
          id: string
          is_admin: boolean
          nome: string | null
          plano: string
          pro_ate: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          apoiador_oficial?: boolean
          created_at?: string
          desativada_em?: string | null
          id: string
          is_admin?: boolean
          nome?: string | null
          plano?: string
          pro_ate?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          apoiador_oficial?: boolean
          created_at?: string
          desativada_em?: string | null
          id?: string
          is_admin?: boolean
          nome?: string | null
          plano?: string
          pro_ate?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      planos_manutencao: {
        Row: {
          ativo: boolean
          categoria: string
          created_at: string
          especificacao: string | null
          id: string
          intervalo_km: number | null
          intervalo_meses: number | null
          nome: string
          ordem: number
          primeiro_marco_km: number | null
          primeiro_prazo_meses: number | null
          severo_reduz_metade: boolean
          tipo_regra: string
          tolerancia_dias: number
          tolerancia_km: number
          tolerancia_primeiro_dias: number
          tolerancia_primeiro_km: number
          updated_at: string
          user_id: string
          veiculo_id: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          categoria?: string
          created_at?: string
          especificacao?: string | null
          id?: string
          intervalo_km?: number | null
          intervalo_meses?: number | null
          nome: string
          ordem?: number
          primeiro_marco_km?: number | null
          primeiro_prazo_meses?: number | null
          severo_reduz_metade?: boolean
          tipo_regra: string
          tolerancia_dias?: number
          tolerancia_km?: number
          tolerancia_primeiro_dias?: number
          tolerancia_primeiro_km?: number
          updated_at?: string
          user_id: string
          veiculo_id: string
        }
        Update: {
          ativo?: boolean
          categoria?: string
          created_at?: string
          especificacao?: string | null
          id?: string
          intervalo_km?: number | null
          intervalo_meses?: number | null
          nome?: string
          ordem?: number
          primeiro_marco_km?: number | null
          primeiro_prazo_meses?: number | null
          severo_reduz_metade?: boolean
          tipo_regra?: string
          tolerancia_dias?: number
          tolerancia_km?: number
          tolerancia_primeiro_dias?: number
          tolerancia_primeiro_km?: number
          updated_at?: string
          user_id?: string
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "planos_manutencao_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          device_label: string | null
          disabled_at: string | null
          endpoint: string
          id: string
          last_used_at: string | null
          p256dh: string
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          device_label?: string | null
          disabled_at?: string | null
          endpoint: string
          id?: string
          last_used_at?: string | null
          p256dh: string
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          device_label?: string | null
          disabled_at?: string | null
          endpoint?: string
          id?: string
          last_used_at?: string | null
          p256dh?: string
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      rotinas_veiculo: {
        Row: {
          ativo: boolean
          codigo: string
          created_at: string
          descricao: string | null
          dica_recomendacao: string | null
          id: string
          intervalo_dias: number
          intervalo_recomendado_dias: number | null
          notificar_push: boolean
          ordem: number
          titulo: string
          ultima_verificacao_em: string
          updated_at: string
          user_id: string
          veiculo_id: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          codigo?: string
          created_at?: string
          descricao?: string | null
          dica_recomendacao?: string | null
          id?: string
          intervalo_dias: number
          intervalo_recomendado_dias?: number | null
          notificar_push?: boolean
          ordem?: number
          titulo: string
          ultima_verificacao_em?: string
          updated_at?: string
          user_id: string
          veiculo_id: string
        }
        Update: {
          ativo?: boolean
          codigo?: string
          created_at?: string
          descricao?: string | null
          dica_recomendacao?: string | null
          id?: string
          intervalo_dias?: number
          intervalo_recomendado_dias?: number | null
          notificar_push?: boolean
          ordem?: number
          titulo?: string
          ultima_verificacao_em?: string
          updated_at?: string
          user_id?: string
          veiculo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rotinas_veiculo_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      user_notifications: {
        Row: {
          category: string
          created_at: string
          id: string
          message: string
          read_at: string | null
          title: string
          url: string
          user_id: string
          veiculo_id: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          id?: string
          message: string
          read_at?: string | null
          title: string
          url?: string
          user_id: string
          veiculo_id?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          message?: string
          read_at?: string | null
          title?: string
          url?: string
          user_id?: string
          veiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_notifications_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      uso_ia: {
        Row: {
          created_at: string
          id: string
          tipo: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          tipo: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          tipo?: string
          user_id?: string
        }
        Relationships: []
      }
      veiculos: {
        Row: {
          ano: number | null
          apelido: string
          capacidade_tanque_litros: number
          combustiveis_aceitos: string[]
          created_at: string
          data_emissao_nf: string | null
          data_entrega: string | null
          id: string
          is_default: boolean
          marca: string
          modelo: string
          modo_uso_severo: boolean
          placa: string | null
          pressao_dianteiro_psi: number | null
          pressao_traseiro_psi: number | null
          reserva_litros: number | null
          tipo: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ano?: number | null
          apelido: string
          capacidade_tanque_litros: number
          combustiveis_aceitos?: string[]
          created_at?: string
          data_emissao_nf?: string | null
          data_entrega?: string | null
          id?: string
          is_default?: boolean
          marca: string
          modelo: string
          modo_uso_severo?: boolean
          placa?: string | null
          pressao_dianteiro_psi?: number | null
          pressao_traseiro_psi?: number | null
          reserva_litros?: number | null
          tipo: string
          updated_at?: string
          user_id: string
        }
        Update: {
          ano?: number | null
          apelido?: string
          capacidade_tanque_litros?: number
          combustiveis_aceitos?: string[]
          created_at?: string
          data_emissao_nf?: string | null
          data_entrega?: string | null
          id?: string
          is_default?: boolean
          marca?: string
          modelo?: string
          modo_uso_severo?: boolean
          placa?: string | null
          pressao_dianteiro_psi?: number | null
          pressao_traseiro_psi?: number | null
          reserva_litros?: number | null
          tipo?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      viagens: {
        Row: {
          created_at: string
          data_fim: string | null
          data_inicio: string | null
          data_prevista_fim: string | null
          data_prevista_inicio: string | null
          destino: string | null
          evitar_noite?: boolean | null
          historia_gerada: string | null
          hora_saida_padrao?: string | null
          id: string
          km_estimado: number | null
          modo_chuva?: boolean | null
          observacoes: string | null
          odo_fim: number | null
          odo_inicio: number | null
          origem: string | null
          status: string
          titulo: string
          updated_at: string
          user_id: string
          veiculo_id: string
          velocidade_media_kmh?: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_fim?: string | null
          data_inicio?: string | null
          data_prevista_fim?: string | null
          data_prevista_inicio?: string | null
          destino?: string | null
          evitar_noite?: boolean | null
          historia_gerada?: string | null
          hora_saida_padrao?: string | null
          id?: string
          km_estimado?: number | null
          modo_chuva?: boolean | null
          observacoes?: string | null
          odo_fim?: number | null
          odo_inicio?: number | null
          origem?: string | null
          status?: string
          titulo: string
          updated_at?: string
          user_id: string
          veiculo_id: string
          velocidade_media_kmh?: number | null
        }
        Update: {
          created_at?: string
          data_fim?: string | null
          data_inicio?: string | null
          data_prevista_fim?: string | null
          data_prevista_inicio?: string | null
          destino?: string | null
          evitar_noite?: boolean | null
          historia_gerada?: string | null
          hora_saida_padrao?: string | null
          id?: string
          km_estimado?: number | null
          modo_chuva?: boolean | null
          observacoes?: string | null
          odo_fim?: number | null
          odo_inicio?: number | null
          origem?: string | null
          status?: string
          titulo?: string
          updated_at?: string
          user_id?: string
          veiculo_id?: string
          velocidade_media_kmh?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "viagens_veiculo_id_fkey"
            columns: ["veiculo_id"]
            isOneToOne: false
            referencedRelation: "veiculos"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_get_overview: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_list_users: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_update_user_account: {
        Args: {
          p_add_pro_days?: number | null
          p_apoiador_oficial?: boolean | null
          p_clear_pro_expiration?: boolean
          p_is_admin?: boolean | null
          p_plano?: string | null
          p_status?: string | null
          p_target_user_id: string
        }
        Returns: Json
      }
      consume_ai_quota: {
        Args: {
          p_tipo: string
        }
        Returns: Json
      }
      get_ai_quota_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
