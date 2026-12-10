// Tipos de la base, generados desde Supabase (generate_typescript_types). No se editan a mano:
// se regeneran cada vez que se aplica una migración (ver db/LEEME.md).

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
      administradores: {
        Row: {
          correo: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          correo: string
          created_at?: string
        }
        Update: {
          correo?: string
          created_at?: string
        }
        Relationships: []
      }
      ajustes: {
        Row: {
          clasificar_por: string
          created_at: string
          entidad_id: string
          horas_para_responder: number
          id: string
          jefe_aprueba_fraccionamiento: boolean
          jefe_aprueba_horas: boolean
          jefe_aprueba_permuta: boolean
          jefe_aprueba_traspaso: boolean
          nodo_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          clasificar_por?: string
          created_at?: string
          entidad_id: string
          horas_para_responder?: number
          id?: string
          jefe_aprueba_fraccionamiento?: boolean
          jefe_aprueba_horas?: boolean
          jefe_aprueba_permuta?: boolean
          jefe_aprueba_traspaso?: boolean
          nodo_id: string
          updated_at?: string
        }
        Update: {
          clasificar_por?: string
          created_at?: string
          entidad_id?: string
          horas_para_responder?: number
          id?: string
          jefe_aprueba_fraccionamiento?: boolean
          jefe_aprueba_horas?: boolean
          jefe_aprueba_permuta?: boolean
          jefe_aprueba_traspaso?: boolean
          nodo_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ajustes_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ajustes_nodo_id_entidad_id_fkey"
            columns: ["nodo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "nodos"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      ausencias: {
        Row: {
          created_at: string
          detalle: string | null
          entidad_id: string
          estado: string
          fin: string
          id: string
          inicio: string
          persona_id: string
          resuelta_en: string | null
          resuelta_por: string | null
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detalle?: string | null
          entidad_id: string
          estado?: string
          fin: string
          id?: string
          inicio: string
          persona_id: string
          resuelta_en?: string | null
          resuelta_por?: string | null
          tipo: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          detalle?: string | null
          entidad_id?: string
          estado?: string
          fin?: string
          id?: string
          inicio?: string
          persona_id?: string
          resuelta_en?: string | null
          resuelta_por?: string | null
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ausencias_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ausencias_persona_id_entidad_id_fkey"
            columns: ["persona_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "ausencias_resuelta_por_entidad_id_fkey"
            columns: ["resuelta_por", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      avisos: {
        Row: {
          asunto: string
          correo_en: string | null
          created_at: string
          cuerpo: string | null
          enlace: string | null
          entidad_id: string
          id: string
          persona_id: string
          push_en: string | null
          tipo: string
          updated_at: string
          visto_en: string | null
        }
        ComputedFields: never
        Insert: {
          asunto: string
          correo_en?: string | null
          created_at?: string
          cuerpo?: string | null
          enlace?: string | null
          entidad_id: string
          id?: string
          persona_id: string
          push_en?: string | null
          tipo: string
          updated_at?: string
          visto_en?: string | null
        }
        Update: {
          asunto?: string
          correo_en?: string | null
          created_at?: string
          cuerpo?: string | null
          enlace?: string | null
          entidad_id?: string
          id?: string
          persona_id?: string
          push_en?: string | null
          tipo?: string
          updated_at?: string
          visto_en?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "avisos_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avisos_persona_id_entidad_id_fkey"
            columns: ["persona_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      calendarios: {
        Row: {
          created_at: string
          id: string
          incluir_externos: boolean
          revocado_en: string | null
          token_hash: string
          updated_at: string
          usado_en: string | null
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          incluir_externos?: boolean
          revocado_en?: string | null
          token_hash: string
          updated_at?: string
          usado_en?: string | null
          usuario_id: string
        }
        Update: {
          created_at?: string
          id?: string
          incluir_externos?: boolean
          revocado_en?: string | null
          token_hash?: string
          updated_at?: string
          usado_en?: string | null
          usuario_id?: string
        }
        Relationships: []
      }
      cambios: {
        Row: {
          autor: string | null
          created_at: string
          entidad_id: string
          estamento_id: string | null
          evento: string
          fila_id: string
          id: string
          nodo_id: string | null
          nuevo: Json | null
          previo: Json | null
          tabla: string
        }
        ComputedFields: never
        Insert: {
          autor?: string | null
          created_at?: string
          entidad_id: string
          estamento_id?: string | null
          evento: string
          fila_id: string
          id?: string
          nodo_id?: string | null
          nuevo?: Json | null
          previo?: Json | null
          tabla: string
        }
        Update: {
          autor?: string | null
          created_at?: string
          entidad_id?: string
          estamento_id?: string | null
          evento?: string
          fila_id?: string
          id?: string
          nodo_id?: string | null
          nuevo?: Json | null
          previo?: Json | null
          tabla?: string
        }
        Relationships: []
      }
      cargos: {
        Row: {
          created_at: string
          entidad_id: string
          escalon_id: string
          estamento_id: string | null
          id: string
          nodo_id: string
          persona_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entidad_id: string
          escalon_id: string
          estamento_id?: string | null
          id?: string
          nodo_id: string
          persona_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          entidad_id?: string
          escalon_id?: string
          estamento_id?: string | null
          id?: string
          nodo_id?: string
          persona_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cargos_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cargos_escalon_fkey"
            columns: ["escalon_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "escalones"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "cargos_estamento_id_entidad_id_fkey"
            columns: ["estamento_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "estamentos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "cargos_nodo_id_entidad_id_fkey"
            columns: ["nodo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "nodos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "cargos_persona_id_entidad_id_fkey"
            columns: ["persona_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      ciclos: {
        Row: {
          activo: boolean
          created_at: string
          entidad_id: string
          estamento_id: string | null
          fin_de_semana: boolean
          id: string
          nodo_id: string
          nombre: string
          notas: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          created_at?: string
          entidad_id: string
          estamento_id?: string | null
          fin_de_semana?: boolean
          id?: string
          nodo_id: string
          nombre: string
          notas?: string | null
          updated_at?: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          entidad_id?: string
          estamento_id?: string | null
          fin_de_semana?: boolean
          id?: string
          nodo_id?: string
          nombre?: string
          notas?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ciclos_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ciclos_estamento_id_entidad_id_fkey"
            columns: ["estamento_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "estamentos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "ciclos_nodo_id_entidad_id_fkey"
            columns: ["nodo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "nodos"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      cierres: {
        Row: {
          cerrado_por: string
          created_at: string
          ejercicio: number
          entidad_id: string
          estamento_id: string
          id: string
          nodo_id: string
          periodo: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cerrado_por: string
          created_at?: string
          ejercicio: number
          entidad_id: string
          estamento_id: string
          id?: string
          nodo_id: string
          periodo: number
          updated_at?: string
        }
        Update: {
          cerrado_por?: string
          created_at?: string
          ejercicio?: number
          entidad_id?: string
          estamento_id?: string
          id?: string
          nodo_id?: string
          periodo?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cierres_cerrado_por_entidad_id_fkey"
            columns: ["cerrado_por", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "cierres_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cierres_estamento_id_entidad_id_fkey"
            columns: ["estamento_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "estamentos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "cierres_nodo_id_entidad_id_fkey"
            columns: ["nodo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "nodos"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      coberturas: {
        Row: {
          clase: string | null
          created_at: string
          entidad_id: string
          estamento_id: string
          id: string
          nodo_id: string
          reemplaza_tipo_id: string | null
          requeridas: number
          sin_tope: boolean
          tipo_turno_id: string
          tope: number | null
          updated_at: string
          vigente_desde: string | null
          vigente_hasta: string | null
        }
        ComputedFields: never
        Insert: {
          clase?: string | null
          created_at?: string
          entidad_id: string
          estamento_id: string
          id?: string
          nodo_id: string
          reemplaza_tipo_id?: string | null
          requeridas: number
          sin_tope?: boolean
          tipo_turno_id: string
          tope?: number | null
          updated_at?: string
          vigente_desde?: string | null
          vigente_hasta?: string | null
        }
        Update: {
          clase?: string | null
          created_at?: string
          entidad_id?: string
          estamento_id?: string
          id?: string
          nodo_id?: string
          reemplaza_tipo_id?: string | null
          requeridas?: number
          sin_tope?: boolean
          tipo_turno_id?: string
          tope?: number | null
          updated_at?: string
          vigente_desde?: string | null
          vigente_hasta?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "coberturas_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coberturas_estamento_id_entidad_id_fkey"
            columns: ["estamento_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "estamentos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "coberturas_nodo_id_entidad_id_fkey"
            columns: ["nodo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "nodos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "coberturas_reemplaza_tipo_id_entidad_id_fkey"
            columns: ["reemplaza_tipo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "tipos_turno"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "coberturas_tipo_turno_id_entidad_id_fkey"
            columns: ["tipo_turno_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "tipos_turno"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      consentimientos: {
        Row: {
          aceptado_en: string
          created_at: string
          documento: string
          entidad_id: string
          id: string
          persona_id: string
          retirado_en: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aceptado_en?: string
          created_at?: string
          documento: string
          entidad_id: string
          id?: string
          persona_id: string
          retirado_en?: string | null
          updated_at?: string
        }
        Update: {
          aceptado_en?: string
          created_at?: string
          documento?: string
          entidad_id?: string
          id?: string
          persona_id?: string
          retirado_en?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "consentimientos_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consentimientos_persona_id_entidad_id_fkey"
            columns: ["persona_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      contratos: {
        Row: {
          created_at: string
          entidad_id: string
          estamento_id: string
          id: string
          jornada_minutos: number
          jornada_periodo: string
          nodo_id: string
          persona_id: string
          updated_at: string
          vigente_desde: string
          vigente_hasta: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entidad_id: string
          estamento_id: string
          id?: string
          jornada_minutos?: number
          jornada_periodo?: string
          nodo_id: string
          persona_id: string
          updated_at?: string
          vigente_desde?: string
          vigente_hasta?: string | null
        }
        Update: {
          created_at?: string
          entidad_id?: string
          estamento_id?: string
          id?: string
          jornada_minutos?: number
          jornada_periodo?: string
          nodo_id?: string
          persona_id?: string
          updated_at?: string
          vigente_desde?: string
          vigente_hasta?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contratos_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contratos_estamento_id_entidad_id_fkey"
            columns: ["estamento_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "estamentos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "contratos_nodo_id_entidad_id_fkey"
            columns: ["nodo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "nodos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "contratos_persona_id_entidad_id_fkey"
            columns: ["persona_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      correos: {
        Row: {
          correo: string
          created_at: string
          entidad_id: string
          id: string
          persona_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          correo: string
          created_at?: string
          entidad_id: string
          id?: string
          persona_id: string
          updated_at?: string
        }
        Update: {
          correo?: string
          created_at?: string
          entidad_id?: string
          id?: string
          persona_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "correos_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "correos_persona_id_entidad_id_fkey"
            columns: ["persona_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      destinatarios: {
        Row: {
          created_at: string
          entidad_id: string
          id: string
          oferta_id: string
          persona_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entidad_id: string
          id?: string
          oferta_id: string
          persona_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          entidad_id?: string
          id?: string
          oferta_id?: string
          persona_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "destinatarios_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "destinatarios_oferta_id_entidad_id_fkey"
            columns: ["oferta_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "ofertas"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "destinatarios_persona_id_entidad_id_fkey"
            columns: ["persona_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      entidades: {
        Row: {
          created_at: string
          id: string
          nombre: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          nombre: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          nombre?: string
          updated_at?: string
        }
        Relationships: []
      }
      escalones: {
        Row: {
          altura: number
          base: boolean
          capacidades: string[]
          created_at: string
          entidad_id: string
          id: string
          nombre: string
          reporta_a: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          altura: number
          base?: boolean
          capacidades?: string[]
          created_at?: string
          entidad_id: string
          id?: string
          nombre: string
          reporta_a?: string | null
          updated_at?: string
        }
        Update: {
          altura?: number
          base?: boolean
          capacidades?: string[]
          created_at?: string
          entidad_id?: string
          id?: string
          nombre?: string
          reporta_a?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "escalones_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "escalones_reporta_a_entidad_id_fkey"
            columns: ["reporta_a", "entidad_id"]
            isOneToOne: false
            referencedRelation: "escalones"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      estamentos: {
        Row: {
          activo: boolean
          created_at: string
          entidad_id: string
          id: string
          nombre: string
          notas: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          created_at?: string
          entidad_id: string
          id?: string
          nombre: string
          notas?: string | null
          updated_at?: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          entidad_id?: string
          id?: string
          nombre?: string
          notas?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "estamentos_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
        ]
      }
      festivos: {
        Row: {
          ambito: string | null
          cada_anio: boolean
          created_at: string
          entidad_id: string
          estado: string
          fecha: string
          fuente: string | null
          id: string
          nodo_id: string | null
          nombre: string
          origen: string
          pascua: number | null
          revisado_en: string | null
          revisado_por: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ambito?: string | null
          cada_anio?: boolean
          created_at?: string
          entidad_id: string
          estado?: string
          fecha: string
          fuente?: string | null
          id?: string
          nodo_id?: string | null
          nombre: string
          origen?: string
          pascua?: number | null
          revisado_en?: string | null
          revisado_por?: string | null
          updated_at?: string
        }
        Update: {
          ambito?: string | null
          cada_anio?: boolean
          created_at?: string
          entidad_id?: string
          estado?: string
          fecha?: string
          fuente?: string | null
          id?: string
          nodo_id?: string | null
          nombre?: string
          origen?: string
          pascua?: number | null
          revisado_en?: string | null
          revisado_por?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "festivos_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "festivos_nodo_id_entidad_id_fkey"
            columns: ["nodo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "nodos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "festivos_revisado_por_entidad_id_fkey"
            columns: ["revisado_por", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      fijos: {
        Row: {
          activo: boolean
          created_at: string
          desde: string
          desde_hora: string | null
          desplazamiento: number
          dia_semana: number
          entidad_id: string
          estamento_id: string
          hasta: string | null
          hasta_hora: string | null
          id: string
          nodo_id: string
          nota: string | null
          persona_id: string
          prioridad: number
          semanas: number[] | null
          tipo_turno_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          created_at?: string
          desde: string
          desde_hora?: string | null
          desplazamiento?: number
          dia_semana: number
          entidad_id: string
          estamento_id: string
          hasta?: string | null
          hasta_hora?: string | null
          id?: string
          nodo_id: string
          nota?: string | null
          persona_id: string
          prioridad?: number
          semanas?: number[] | null
          tipo_turno_id: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          desde?: string
          desde_hora?: string | null
          desplazamiento?: number
          dia_semana?: number
          entidad_id?: string
          estamento_id?: string
          hasta?: string | null
          hasta_hora?: string | null
          id?: string
          nodo_id?: string
          nota?: string | null
          persona_id?: string
          prioridad?: number
          semanas?: number[] | null
          tipo_turno_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fijos_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fijos_estamento_id_entidad_id_fkey"
            columns: ["estamento_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "estamentos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "fijos_nodo_id_entidad_id_fkey"
            columns: ["nodo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "nodos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "fijos_persona_id_entidad_id_fkey"
            columns: ["persona_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "fijos_tipo_turno_id_entidad_id_fkey"
            columns: ["tipo_turno_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "tipos_turno"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      formatos_planilla: {
        Row: {
          created_at: string
          definicion: NonNullable<Json>
          entidad_id: string
          estamento_id: string
          id: string
          nodo_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          definicion: NonNullable<Json>
          entidad_id: string
          estamento_id: string
          id?: string
          nodo_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          definicion?: NonNullable<Json>
          entidad_id?: string
          estamento_id?: string
          id?: string
          nodo_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "formatos_planilla_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "formatos_planilla_estamento_id_entidad_id_fkey"
            columns: ["estamento_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "estamentos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "formatos_planilla_nodo_id_entidad_id_fkey"
            columns: ["nodo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "nodos"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      incumplimientos: {
        Row: {
          compensable: boolean
          compensado_en: string | null
          compensado_por: string | null
          created_at: string
          detalle: string
          dureza: string
          entidad_id: string
          forzado_por: string | null
          id: string
          minutos_faltantes: number | null
          motivo: string
          nota: string | null
          persona_id: string
          regla_id: string
          turno_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          compensable: boolean
          compensado_en?: string | null
          compensado_por?: string | null
          created_at?: string
          detalle: string
          dureza: string
          entidad_id: string
          forzado_por?: string | null
          id?: string
          minutos_faltantes?: number | null
          motivo: string
          nota?: string | null
          persona_id: string
          regla_id: string
          turno_id: string
          updated_at?: string
        }
        Update: {
          compensable?: boolean
          compensado_en?: string | null
          compensado_por?: string | null
          created_at?: string
          detalle?: string
          dureza?: string
          entidad_id?: string
          forzado_por?: string | null
          id?: string
          minutos_faltantes?: number | null
          motivo?: string
          nota?: string | null
          persona_id?: string
          regla_id?: string
          turno_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "incumplimientos_compensado_por_entidad_id_fkey"
            columns: ["compensado_por", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "incumplimientos_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "incumplimientos_forzado_por_entidad_id_fkey"
            columns: ["forzado_por", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "incumplimientos_persona_id_entidad_id_fkey"
            columns: ["persona_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "incumplimientos_regla_id_entidad_id_fkey"
            columns: ["regla_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "reglas"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "incumplimientos_turno_id_entidad_id_fkey"
            columns: ["turno_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "turnos"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      intereses: {
        Row: {
          created_at: string
          entidad_id: string
          estado: string
          id: string
          marcado_en: string
          oferta_id: string
          persona_id: string
          retirado_en: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entidad_id: string
          estado?: string
          id?: string
          marcado_en?: string
          oferta_id: string
          persona_id: string
          retirado_en?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          entidad_id?: string
          estado?: string
          id?: string
          marcado_en?: string
          oferta_id?: string
          persona_id?: string
          retirado_en?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "intereses_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "intereses_oferta_id_entidad_id_fkey"
            columns: ["oferta_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "ofertas"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "intereses_persona_id_entidad_id_fkey"
            columns: ["persona_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      movimientos: {
        Row: {
          autor_id: string | null
          created_at: string
          ejercicio: number | null
          en_jornada: boolean
          entidad_id: string
          estamento_id: string
          fecha: string
          id: string
          minutos: number
          motivo: string | null
          nodo_id: string
          periodo: number | null
          persona_id: string
          tipo: string
          turno_id: string | null
        }
        ComputedFields: never
        Insert: {
          autor_id?: string | null
          created_at?: string
          ejercicio?: never
          en_jornada?: boolean
          entidad_id: string
          estamento_id: string
          fecha: string
          id?: string
          minutos: number
          motivo?: string | null
          nodo_id: string
          periodo?: never
          persona_id: string
          tipo: string
          turno_id?: string | null
        }
        Update: {
          autor_id?: string | null
          created_at?: string
          ejercicio?: never
          en_jornada?: boolean
          entidad_id?: string
          estamento_id?: string
          fecha?: string
          id?: string
          minutos?: number
          motivo?: string | null
          nodo_id?: string
          periodo?: never
          persona_id?: string
          tipo?: string
          turno_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "movimientos_autor_id_entidad_id_fkey"
            columns: ["autor_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "movimientos_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_estamento_id_entidad_id_fkey"
            columns: ["estamento_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "estamentos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "movimientos_nodo_id_entidad_id_fkey"
            columns: ["nodo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "nodos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "movimientos_persona_id_entidad_id_fkey"
            columns: ["persona_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "movimientos_turno_id_entidad_id_fkey"
            columns: ["turno_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "turnos"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      nodos: {
        Row: {
          activo: boolean
          created_at: string
          entidad_id: string
          id: string
          nombre: string
          padre_id: string | null
          pais: string | null
          region: string | null
          ruta: unknown
          tipo: string
          updated_at: string
          zona_horaria: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          created_at?: string
          entidad_id: string
          id?: string
          nombre: string
          padre_id?: string | null
          pais?: string | null
          region?: string | null
          ruta: unknown
          tipo?: string
          updated_at?: string
          zona_horaria: string
        }
        Update: {
          activo?: boolean
          created_at?: string
          entidad_id?: string
          id?: string
          nombre?: string
          padre_id?: string | null
          pais?: string | null
          region?: string | null
          ruta?: unknown
          tipo?: string
          updated_at?: string
          zona_horaria?: string
        }
        Relationships: [
          {
            foreignKeyName: "nodos_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nodos_padre_id_entidad_id_fkey"
            columns: ["padre_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "nodos"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      nombres_planilla: {
        Row: {
          created_at: string
          entidad_id: string
          formato_id: string
          id: string
          persona_id: string
          texto: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entidad_id: string
          formato_id: string
          id?: string
          persona_id: string
          texto: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          entidad_id?: string
          formato_id?: string
          id?: string
          persona_id?: string
          texto?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "nombres_planilla_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nombres_planilla_formato_id_entidad_id_fkey"
            columns: ["formato_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "formatos_planilla"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "nombres_planilla_persona_id_entidad_id_fkey"
            columns: ["persona_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      ofertas: {
        Row: {
          alcance: string
          asignada_a: string | null
          asignada_en: string | null
          cierra_en: string | null
          creada_por: string
          created_at: string
          criterio: string
          entidad_id: string
          estado: string
          estamento_id: string
          id: string
          nodo_id: string
          turno_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alcance?: string
          asignada_a?: string | null
          asignada_en?: string | null
          cierra_en?: string | null
          creada_por: string
          created_at?: string
          criterio?: string
          entidad_id: string
          estado?: string
          estamento_id: string
          id?: string
          nodo_id: string
          turno_id: string
          updated_at?: string
        }
        Update: {
          alcance?: string
          asignada_a?: string | null
          asignada_en?: string | null
          cierra_en?: string | null
          creada_por?: string
          created_at?: string
          criterio?: string
          entidad_id?: string
          estado?: string
          estamento_id?: string
          id?: string
          nodo_id?: string
          turno_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ofertas_asignada_a_entidad_id_fkey"
            columns: ["asignada_a", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "ofertas_creada_por_entidad_id_fkey"
            columns: ["creada_por", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "ofertas_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ofertas_estamento_id_entidad_id_fkey"
            columns: ["estamento_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "estamentos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "ofertas_nodo_id_entidad_id_fkey"
            columns: ["nodo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "nodos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "ofertas_turno_id_entidad_id_fkey"
            columns: ["turno_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "turnos"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      partes: {
        Row: {
          aceptada_en: string | null
          cede_id: string
          created_at: string
          entidad_id: string
          fin: string
          id: string
          inicio: string
          rechazada_en: string | null
          recibe_id: string
          solicitud_id: string
          turno_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aceptada_en?: string | null
          cede_id: string
          created_at?: string
          entidad_id: string
          fin: string
          id?: string
          inicio: string
          rechazada_en?: string | null
          recibe_id: string
          solicitud_id: string
          turno_id: string
          updated_at?: string
        }
        Update: {
          aceptada_en?: string | null
          cede_id?: string
          created_at?: string
          entidad_id?: string
          fin?: string
          id?: string
          inicio?: string
          rechazada_en?: string | null
          recibe_id?: string
          solicitud_id?: string
          turno_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partes_cede_id_entidad_id_fkey"
            columns: ["cede_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "partes_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partes_recibe_id_entidad_id_fkey"
            columns: ["recibe_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "partes_solicitud_id_entidad_id_fkey"
            columns: ["solicitud_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "solicitudes"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "partes_turno_id_entidad_id_fkey"
            columns: ["turno_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "turnos"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      pasos: {
        Row: {
          ciclo_id: string
          created_at: string
          entidad_id: string
          id: string
          orden: number
          tipo_turno_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ciclo_id: string
          created_at?: string
          entidad_id: string
          id?: string
          orden: number
          tipo_turno_id?: string | null
          updated_at?: string
        }
        Update: {
          ciclo_id?: string
          created_at?: string
          entidad_id?: string
          id?: string
          orden?: number
          tipo_turno_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pasos_ciclo_id_entidad_id_fkey"
            columns: ["ciclo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "ciclos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "pasos_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pasos_tipo_turno_id_entidad_id_fkey"
            columns: ["tipo_turno_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "tipos_turno"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      personas: {
        Row: {
          activo: boolean
          apellidos: string
          created_at: string
          entidad_id: string
          id: string
          nombre: string
          updated_at: string
          usuario_id: string | null
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          apellidos: string
          created_at?: string
          entidad_id: string
          id?: string
          nombre: string
          updated_at?: string
          usuario_id?: string | null
        }
        Update: {
          activo?: boolean
          apellidos?: string
          created_at?: string
          entidad_id?: string
          id?: string
          nombre?: string
          updated_at?: string
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "personas_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
        ]
      }
      peticiones: {
        Row: {
          created_at: string
          ejercicio: number
          entidad_id: string
          estamento_id: string
          guardias_max: number
          guardias_min: number
          id: string
          nodo_id: string
          nota: string | null
          periodo: number
          persona_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ejercicio: number
          entidad_id: string
          estamento_id: string
          guardias_max: number
          guardias_min: number
          id?: string
          nodo_id: string
          nota?: string | null
          periodo: number
          persona_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          ejercicio?: number
          entidad_id?: string
          estamento_id?: string
          guardias_max?: number
          guardias_min?: number
          id?: string
          nodo_id?: string
          nota?: string | null
          periodo?: number
          persona_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "peticiones_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "peticiones_estamento_id_entidad_id_fkey"
            columns: ["estamento_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "estamentos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "peticiones_nodo_id_entidad_id_fkey"
            columns: ["nodo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "nodos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "peticiones_persona_id_entidad_id_fkey"
            columns: ["persona_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      reducciones: {
        Row: {
          created_at: string
          desde: string
          entidad_id: string
          hasta: string
          id: string
          persona_id: string
          porcentaje: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          desde: string
          entidad_id: string
          hasta: string
          id?: string
          persona_id: string
          porcentaje: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          desde?: string
          entidad_id?: string
          hasta?: string
          id?: string
          persona_id?: string
          porcentaje?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "reducciones_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reducciones_persona_id_entidad_id_fkey"
            columns: ["persona_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      reglas: {
        Row: {
          activa: boolean
          clave: string
          compensable: boolean
          created_at: string
          dureza: string
          entidad_id: string
          estamento_id: string | null
          fuente: string | null
          id: string
          nodo_id: string
          persona_id: string | null
          updated_at: string
          valores: NonNullable<Json>
          vigente_desde: string | null
          vigente_hasta: string | null
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          clave: string
          compensable?: boolean
          created_at?: string
          dureza: string
          entidad_id: string
          estamento_id?: string | null
          fuente?: string | null
          id?: string
          nodo_id: string
          persona_id?: string | null
          updated_at?: string
          valores: NonNullable<Json>
          vigente_desde?: string | null
          vigente_hasta?: string | null
        }
        Update: {
          activa?: boolean
          clave?: string
          compensable?: boolean
          created_at?: string
          dureza?: string
          entidad_id?: string
          estamento_id?: string | null
          fuente?: string | null
          id?: string
          nodo_id?: string
          persona_id?: string | null
          updated_at?: string
          valores?: NonNullable<Json>
          vigente_desde?: string | null
          vigente_hasta?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reglas_clave_fkey"
            columns: ["clave"]
            isOneToOne: false
            referencedRelation: "reglas_catalogo"
            referencedColumns: ["clave"]
          },
          {
            foreignKeyName: "reglas_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reglas_estamento_id_entidad_id_fkey"
            columns: ["estamento_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "estamentos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "reglas_nodo_id_entidad_id_fkey"
            columns: ["nodo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "nodos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "reglas_persona_id_entidad_id_fkey"
            columns: ["persona_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      reglas_catalogo: {
        Row: {
          ayuda: string
          clave: string
          created_at: string
          formato: NonNullable<Json>
          id: string
          nombre: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ayuda: string
          clave: string
          created_at?: string
          formato: NonNullable<Json>
          id?: string
          nombre: string
          updated_at?: string
        }
        Update: {
          ayuda?: string
          clave?: string
          created_at?: string
          formato?: NonNullable<Json>
          id?: string
          nombre?: string
          updated_at?: string
        }
        Relationships: []
      }
      rotaciones: {
        Row: {
          ancla: string
          ciclo_id: string
          created_at: string
          desde: string
          entidad_id: string
          estamento_id: string
          hasta: string | null
          id: string
          nodo_id: string
          persona_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ancla: string
          ciclo_id: string
          created_at?: string
          desde: string
          entidad_id: string
          estamento_id: string
          hasta?: string | null
          id?: string
          nodo_id: string
          persona_id: string
          updated_at?: string
        }
        Update: {
          ancla?: string
          ciclo_id?: string
          created_at?: string
          desde?: string
          entidad_id?: string
          estamento_id?: string
          hasta?: string | null
          id?: string
          nodo_id?: string
          persona_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rotaciones_ciclo_id_entidad_id_fkey"
            columns: ["ciclo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "ciclos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "rotaciones_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rotaciones_estamento_id_entidad_id_fkey"
            columns: ["estamento_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "estamentos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "rotaciones_nodo_id_entidad_id_fkey"
            columns: ["nodo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "nodos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "rotaciones_persona_id_entidad_id_fkey"
            columns: ["persona_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      solicitudes: {
        Row: {
          caduca_en: string | null
          created_at: string
          entidad_id: string
          estado: string
          estamento_id: string
          forzada: boolean
          id: string
          mensaje: string | null
          motivo: string | null
          nodo_id: string
          resuelta_en: string | null
          resuelta_por: string | null
          solicitante_id: string
          tipo: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          caduca_en?: string | null
          created_at?: string
          entidad_id: string
          estado?: string
          estamento_id: string
          forzada?: boolean
          id?: string
          mensaje?: string | null
          motivo?: string | null
          nodo_id: string
          resuelta_en?: string | null
          resuelta_por?: string | null
          solicitante_id: string
          tipo: string
          updated_at?: string
        }
        Update: {
          caduca_en?: string | null
          created_at?: string
          entidad_id?: string
          estado?: string
          estamento_id?: string
          forzada?: boolean
          id?: string
          mensaje?: string | null
          motivo?: string | null
          nodo_id?: string
          resuelta_en?: string | null
          resuelta_por?: string | null
          solicitante_id?: string
          tipo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "solicitudes_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "solicitudes_estamento_id_entidad_id_fkey"
            columns: ["estamento_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "estamentos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "solicitudes_nodo_id_entidad_id_fkey"
            columns: ["nodo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "nodos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "solicitudes_resuelta_por_entidad_id_fkey"
            columns: ["resuelta_por", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "solicitudes_solicitante_id_entidad_id_fkey"
            columns: ["solicitante_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      suscripciones_push: {
        Row: {
          clave_auth: string
          created_at: string
          dispositivo: string | null
          endpoint: string
          id: string
          p256dh: string
          updated_at: string
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          clave_auth: string
          created_at?: string
          dispositivo?: string | null
          endpoint: string
          id?: string
          p256dh: string
          updated_at?: string
          usuario_id?: string
        }
        Update: {
          clave_auth?: string
          created_at?: string
          dispositivo?: string | null
          endpoint?: string
          id?: string
          p256dh?: string
          updated_at?: string
          usuario_id?: string
        }
        Relationships: []
      }
      tarifas: {
        Row: {
          clase: string
          created_at: string
          entidad_id: string
          id: string
          importe_hora: number
          moneda: string
          nodo_id: string
          tipo_turno_id: string
          updated_at: string
          vigente_desde: string
          vigente_hasta: string | null
        }
        ComputedFields: never
        Insert: {
          clase: string
          created_at?: string
          entidad_id: string
          id?: string
          importe_hora: number
          moneda: string
          nodo_id: string
          tipo_turno_id: string
          updated_at?: string
          vigente_desde: string
          vigente_hasta?: string | null
        }
        Update: {
          clase?: string
          created_at?: string
          entidad_id?: string
          id?: string
          importe_hora?: number
          moneda?: string
          nodo_id?: string
          tipo_turno_id?: string
          updated_at?: string
          vigente_desde?: string
          vigente_hasta?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tarifas_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tarifas_nodo_id_entidad_id_fkey"
            columns: ["nodo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "nodos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "tarifas_tipo_turno_id_entidad_id_fkey"
            columns: ["tipo_turno_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "tipos_turno"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      tipos_externos: {
        Row: {
          color: string
          created_at: string
          id: string
          importe: number | null
          inicio_local: string
          lugar: string | null
          minutos: number
          moneda: string | null
          nombre: string
          sigla: string
          trabajo: boolean
          updated_at: string
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          id?: string
          importe?: number | null
          inicio_local?: string
          lugar?: string | null
          minutos?: number
          moneda?: string | null
          nombre: string
          sigla: string
          trabajo?: boolean
          updated_at?: string
          usuario_id?: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          importe?: number | null
          inicio_local?: string
          lugar?: string | null
          minutos?: number
          moneda?: string | null
          nombre?: string
          sigla?: string
          trabajo?: boolean
          updated_at?: string
          usuario_id?: string
        }
        Relationships: []
      }
      tipos_turno: {
        Row: {
          activo: boolean
          color: string
          created_at: string
          cuenta_en_jornada: boolean
          entidad_id: string
          estamento_id: string | null
          guardia: boolean
          id: string
          inicio_local: string
          minutos: number
          minutos_pase: number
          nocturno: boolean
          nodo_id: string
          nombre: string
          ordinario: boolean
          sigla: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          color?: string
          created_at?: string
          cuenta_en_jornada?: boolean
          entidad_id: string
          estamento_id?: string | null
          guardia?: boolean
          id?: string
          inicio_local: string
          minutos: number
          minutos_pase?: number
          nocturno?: boolean
          nodo_id: string
          nombre: string
          ordinario?: boolean
          sigla: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          color?: string
          created_at?: string
          cuenta_en_jornada?: boolean
          entidad_id?: string
          estamento_id?: string | null
          guardia?: boolean
          id?: string
          inicio_local?: string
          minutos?: number
          minutos_pase?: number
          nocturno?: boolean
          nodo_id?: string
          nombre?: string
          ordinario?: boolean
          sigla?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tipos_turno_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tipos_turno_estamento_id_entidad_id_fkey"
            columns: ["estamento_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "estamentos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "tipos_turno_nodo_id_entidad_id_fkey"
            columns: ["nodo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "nodos"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      turnos: {
        Row: {
          created_at: string
          entidad_id: string
          estado: string
          estamento_id: string
          exceso_motivo: string | null
          exceso_por: string | null
          fin: string
          id: string
          inicio: string
          nodo_id: string
          nota: string | null
          origen: string
          persona_id: string | null
          persona_publicada_id: string | null
          publicado_en: string | null
          tipo_turno_id: string
          turno_origen_id: string | null
          updated_at: string
          _minutos_pase: number | null
        }
        ComputedFields: "_minutos_pase"
        Insert: {
          created_at?: string
          entidad_id: string
          estado?: string
          estamento_id: string
          exceso_motivo?: string | null
          exceso_por?: string | null
          fin: string
          id?: string
          inicio: string
          nodo_id: string
          nota?: string | null
          origen?: string
          persona_id?: string | null
          persona_publicada_id?: string | null
          publicado_en?: string | null
          tipo_turno_id: string
          turno_origen_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          entidad_id?: string
          estado?: string
          estamento_id?: string
          exceso_motivo?: string | null
          exceso_por?: string | null
          fin?: string
          id?: string
          inicio?: string
          nodo_id?: string
          nota?: string | null
          origen?: string
          persona_id?: string | null
          persona_publicada_id?: string | null
          publicado_en?: string | null
          tipo_turno_id?: string
          turno_origen_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "turnos_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "turnos_estamento_id_entidad_id_fkey"
            columns: ["estamento_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "estamentos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "turnos_exceso_por_entidad_id_fkey"
            columns: ["exceso_por", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "turnos_nodo_id_entidad_id_fkey"
            columns: ["nodo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "nodos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "turnos_persona_id_entidad_id_fkey"
            columns: ["persona_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "turnos_persona_publicada_id_entidad_id_fkey"
            columns: ["persona_publicada_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "turnos_tipo_turno_id_entidad_id_fkey"
            columns: ["tipo_turno_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "tipos_turno"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "turnos_turno_origen_id_entidad_id_fkey"
            columns: ["turno_origen_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "turnos"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      turnos_externos: {
        Row: {
          created_at: string
          fin: string
          id: string
          importe: number | null
          inicio: string
          lugar: string
          moneda: string | null
          nota: string | null
          tipo_externo_id: string | null
          updated_at: string
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fin: string
          id?: string
          importe?: number | null
          inicio: string
          lugar: string
          moneda?: string | null
          nota?: string | null
          tipo_externo_id?: string | null
          updated_at?: string
          usuario_id?: string
        }
        Update: {
          created_at?: string
          fin?: string
          id?: string
          importe?: number | null
          inicio?: string
          lugar?: string
          moneda?: string | null
          nota?: string | null
          tipo_externo_id?: string | null
          updated_at?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "turnos_externos_tipo_fkey"
            columns: ["tipo_externo_id", "usuario_id"]
            isOneToOne: false
            referencedRelation: "tipos_externos"
            referencedColumns: ["id", "usuario_id"]
          },
        ]
      }
      validaciones: {
        Row: {
          created_at: string
          ejercicio: number
          entidad_id: string
          estamento_id: string
          id: string
          nodo_id: string
          periodo: number
          updated_at: string
          validado_por: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ejercicio: number
          entidad_id: string
          estamento_id: string
          id?: string
          nodo_id: string
          periodo: number
          updated_at?: string
          validado_por: string
        }
        Update: {
          created_at?: string
          ejercicio?: number
          entidad_id?: string
          estamento_id?: string
          id?: string
          nodo_id?: string
          periodo?: number
          updated_at?: string
          validado_por?: string
        }
        Relationships: [
          {
            foreignKeyName: "validaciones_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "validaciones_estamento_id_entidad_id_fkey"
            columns: ["estamento_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "estamentos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "validaciones_nodo_id_entidad_id_fkey"
            columns: ["nodo_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "nodos"
            referencedColumns: ["id", "entidad_id"]
          },
          {
            foreignKeyName: "validaciones_validado_por_entidad_id_fkey"
            columns: ["validado_por", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
    }
    Views: {
      saldos: {
        Row: {
          ajuste: number | null
          cambio_hora: number | null
          ejercicio: number | null
          entidad_id: string | null
          minutos_aparte: number | null
          minutos_jornada: number | null
          pago_extra: number | null
          periodo: number | null
          persona_id: string | null
          realizado: number | null
          saldo_anterior: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "movimientos_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_persona_id_entidad_id_fkey"
            columns: ["persona_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
      saldos_anuales: {
        Row: {
          ejercicio: number | null
          entidad_id: string | null
          minutos_aparte: number | null
          minutos_jornada: number | null
          objetivo: number | null
          persona_id: string | null
          saldo: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "movimientos_entidad_id_fkey"
            columns: ["entidad_id"]
            isOneToOne: false
            referencedRelation: "entidades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_persona_id_entidad_id_fkey"
            columns: ["persona_id", "entidad_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id", "entidad_id"]
          },
        ]
      }
    }
    Functions: {
      _admin_activo: { Args: Record<PropertyKey, never>; Returns: boolean }
      _aplicar_ausencia: { Args: { p_ausencia: string }; Returns: string[] }
      _aplicar_cobertura: {
        Args: { p_cambiados: string[]; p_forzar: boolean; p_motivo: string }
        Returns: number
      }
      _aplicar_reglas: {
        Args: { p_cambiados: string[]; p_forzar: boolean; p_motivo: string }
        Returns: number
      }
      _aplicar_solicitud: {
        Args: { p_forzar: boolean; p_motivo: string; p_solicitud: string }
        Returns: number
      }
      _ausencia_bloquea: { Args: { p_tipo: string }; Returns: boolean }
      _avisar: {
        Args: {
          p_asunto: string
          p_cuerpo: string
          p_enlace: string
          p_personas: string[]
          p_tipo: string
        }
        Returns: undefined
      }
      _cambios_solicitud: { Args: { p_solicitud: string }; Returns: string[] }
      _cargos_activos: { Args: Record<PropertyKey, never>; Returns: string[] }
      _cerrar_original: { Args: { p_original: string }; Returns: undefined }
      _clase_dia: { Args: { p_fecha: string; p_nodo: string }; Returns: string }
      _cobertura_clase: {
        Args: {
          p_clase: string
          p_estamento: string
          p_fecha: string
          p_nodo: string
          p_tipo: string
        }
        Returns: {
          reemplaza: string
          requeridas: number
          tope: number
        }[]
      }
      _cobertura_rango: {
        Args: {
          p_desde: string
          p_estados: string[]
          p_estamento: string
          p_hasta: string
          p_nodo: string
          p_sin?: string[]
        }
        Returns: {
          clase: string
          cubiertas: number
          cubierto_por: string
          en_lugar_de: string
          fecha: string
          festivo: string
          festivo_sin_revisar: boolean
          inicio_local: string
          justificados: number
          minutos: number
          ocupados: number
          por_cambiar: number
          reemplazos: number
          requeridas: number
          requeridas_base: number
          sin_cubrir: number
          tipo_turno_id: string
          tope: number
          tope_base: number
        }[]
      }
      _describir_tramo: {
        Args: { p_fin: string; p_inicio: string; p_turno: string }
        Returns: string
      }
      _describir_turno: { Args: { p_turno: string }; Returns: string }
      _dia_texto: { Args: { p_fecha: string }; Returns: string }
      _es_destinatario: { Args: { p_oferta: string }; Returns: boolean }
      _es_integrante_de: {
        Args: { p_estamento: string; p_nodo: string; p_persona: string }
        Returns: boolean
      }
      _evaluar: {
        Args: { p_cambiados: string[] }
        Returns: {
          clave: string
          compensable: boolean
          detalle: string
          dureza: string
          minutos_faltantes: number
          persona_id: string
          regla_id: string
          turno_id: string
        }[]
      }
      _excesos: {
        Args: { p_cambiados: string[] }
        Returns: {
          clase: string
          detalle: string
          estamento_id: string
          fecha: string
          nodo_id: string
          ocupados: number
          sobran: number
          sobrantes: string[]
          tipo_turno_id: string
          tope: number
        }[]
      }
      _festivo_cae: {
        Args: {
          p_base: string
          p_cada_anio: boolean
          p_fecha: string
          p_pascua: number
        }
        Returns: boolean
      }
      _festivo_de: {
        Args: { p_fecha: string; p_nodo: string }
        Returns: {
          estado: string
          nombre: string
        }[]
      }
      _fraccionar: {
        Args: { p_tramos: Json; p_turno: string }
        Returns: string[]
      }
      _gestiona_oferta: { Args: { p_oferta: string }; Returns: boolean }
      _gestores: {
        Args: { p_estamento: string; p_nodo: string }
        Returns: string[]
      }
      _gestores_de_persona: { Args: { p_persona: string }; Returns: string[] }
      _horas: { Args: { p_minutos: number }; Returns: string }
      _libre: {
        Args: {
          p_excepto: string[]
          p_fin: string
          p_inicio: string
          p_persona: string
        }
        Returns: undefined
      }
      _mayuscula: { Args: { p_texto: string }; Returns: string }
      _minutos_pase: {
        Args: {
          t: Omit<
            Database["public"]["Tables"]["turnos"]["Row"],
            Database["public"]["Tables"]["turnos"]["ComputedFields"]
          >
        }
        Returns: number
      }
      _n_personas: { Args: { p_n: number }; Returns: string }
      _n_turnos: { Args: { p_n: number }; Returns: string }
      _nombre: { Args: { p_persona: string }; Returns: string }
      _nombre_ausencia: { Args: { p_tipo: string }; Returns: string }
      _nombre_mes: {
        Args: { p_ejercicio: number; p_periodo: number }
        Returns: string
      }
      _nombre_tipo: { Args: { p_tipo: string }; Returns: string }
      _nueva_solicitud: {
        Args: {
          p_mensaje: string
          p_tipo: string
          p_turno: Omit<
            Database["public"]["Tables"]["turnos"]["Row"],
            Database["public"]["Tables"]["turnos"]["ComputedFields"]
          >
          p_yo: string
        }
        Returns: string
      }
      _participantes: { Args: { p_solicitud: string }; Returns: string[] }
      _pasar_al_jefe: { Args: { p_solicitud: string }; Returns: string }
      _perfil_pedido: { Args: Record<PropertyKey, never>; Returns: string }
      _puede_calendario: { Args: { p_nodo: string }; Returns: boolean }
      _puede_proponer: {
        Args: {
          p_turno: Omit<
            Database["public"]["Tables"]["turnos"]["Row"],
            Database["public"]["Tables"]["turnos"]["ComputedFields"]
          >
          p_yo: string
        }
        Returns: undefined
      }
      _puede_sobre_persona: {
        Args: { p_capacidad: string; p_persona: string }
        Returns: boolean
      }
      _puedo_ver_solicitud: { Args: { p_solicitud: string }; Returns: boolean }
      _puestos: {
        Args: {
          p_desde: string
          p_estados: string[]
          p_estamento: string
          p_hasta: string
          p_nodo: string
        }
        Returns: {
          ausentes: string[]
          creado: string
          cubierto: boolean
          fecha: string
          justificado: boolean
          ocupado: boolean
          personas: string[]
          puesto: string
          tipo_turno_id: string
          turnos: string[]
        }[]
      }
      _registrar_horas: {
        Args: {
          p_signo: number
          t: Omit<
            Database["public"]["Tables"]["turnos"]["Row"],
            Database["public"]["Tables"]["turnos"]["ComputedFields"]
          >
        }
        Returns: undefined
      }
      _responsables_calendario: { Args: { p_nodo: string }; Returns: string[] }
      _sin_pendientes: { Args: { p_turnos: string[] }; Returns: undefined }
      _turno_de: { Args: { p_tipo: string }; Returns: string }
      _turnos_en: {
        Args: { p_fin: string; p_inicio: string; p_persona: string }
        Returns: string[]
      }
      _validar_tramos: {
        Args: {
          p_permite_hueco: boolean
          p_tramos: Json
          p_turno: Omit<
            Database["public"]["Tables"]["turnos"]["Row"],
            Database["public"]["Tables"]["turnos"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      _zona_de_persona: { Args: { p_persona: string }; Returns: string }
      ajustes_de: {
        Args: { p_nodo: string }
        Returns: {
          clasificar_por: string
          created_at: string
          entidad_id: string
          horas_para_responder: number
          id: string
          jefe_aprueba_fraccionamiento: boolean
          jefe_aprueba_horas: boolean
          jefe_aprueba_permuta: boolean
          jefe_aprueba_traspaso: boolean
          nodo_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "ajustes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      alcance: {
        Args: { p_capacidad: string }
        Returns: {
          estamento_id: string
          nodo_id: string
        }[]
      }
      anonimizar_persona: { Args: { p_persona: string }; Returns: undefined }
      aplicar_sugerencia: {
        Args: {
          p_ejercicio: number
          p_estamento: string
          p_nodo: string
          p_periodo: number
          p_turnos: Json
        }
        Returns: Json
      }
      apuntarse: { Args: { p_oferta: string }; Returns: string }
      asignar_oferta: {
        Args: {
          p_forzar?: boolean
          p_motivo?: string
          p_oferta: string
          p_persona?: string
        }
        Returns: string
      }
      asignar_turno: {
        Args: {
          p_estamento: string
          p_fecha: string
          p_forzar?: boolean
          p_motivo?: string
          p_nodo: string
          p_persona: string
          p_tipo_turno: string
        }
        Returns: string
      }
      avisos_agenda: {
        Args: {
          p_excluir?: string
          p_fin: string
          p_inicio: string
          p_trabajo?: boolean
        }
        Returns: {
          clase: string
          fin: string
          inicio: string
          limite: number
          medida: number
          nombre: string
          sigla: string
        }[]
      }
      borrarse: { Args: { p_oferta: string }; Returns: undefined }
      caducar_solicitudes: { Args: Record<PropertyKey, never>; Returns: number }
      calendario_de: { Args: { p_nodo: string }; Returns: string }
      calendario_ics: {
        Args: { p_token: string }
        Returns: {
          actualizado: string
          estado: string
          fin: string
          id: string
          inicio: string
          nombre: string
          sigla: string
          unidad: string
        }[]
      }
      cancelar_solicitud: { Args: { p_solicitud: string }; Returns: undefined }
      cobertura: {
        Args: {
          p_desde: string
          p_estamento: string
          p_hasta: string
          p_nodo: string
        }
        Returns: {
          clase: string
          cubiertas: number
          cubierto_por: string
          de_mas: number
          de_mas_sin_motivo: number
          en_lugar_de: string
          falta: number
          fecha: string
          festivo: string
          festivo_sin_revisar: boolean
          por_cambiar: number
          reemplazos: number
          requeridas: number
          sin_cubrir: number
          tipo_turno_id: string
          tope: number
        }[]
      }
      crear_calendario: {
        Args: { p_incluir_externos?: boolean }
        Returns: string
      }
      crear_entidad: {
        Args: {
          p_nodo_raiz: string
          p_nombre: string
          p_tipo_raiz: string
          p_zona_horaria: string
        }
        Returns: string
      }
      cuenta_mes: {
        Args: {
          p_ejercicio: number
          p_estamento: string
          p_nodo: string
          p_periodo: number
        }
        Returns: {
          ausencias: number
          guardias: number
          guardias_max: number
          guardias_min: number
          laborables: number
          minutos_guardia: number
          minutos_jornada: number
          minutos_otros: number
          nombre: string
          otros: number
          persona_id: string
          reduccion: number
          reduccion_bolsa: number
          reduccion_bolsa_mes: number
          reduccion_desde: string
          reduccion_hasta: string
          reduccion_porcentaje: number
          reduccion_usada: number
          sin_justificar: number
          trabajados: number
          valorados: number
        }[]
      }
      datos_sugerencia: {
        Args: {
          p_ejercicio: number
          p_estamento: string
          p_nodo: string
          p_periodo: number
        }
        Returns: Json
      }
      definir_cobertura: {
        Args: {
          p_desde?: string
          p_estamento: string
          p_filas: Json
          p_nodo: string
        }
        Returns: number
      }
      definir_reduccion: {
        Args: {
          p_desde: string
          p_hasta: string
          p_persona: string
          p_porcentaje: number
        }
        Returns: undefined
      }
      domingo_de_pascua: { Args: { p_anio: number }; Returns: string }
      eliminar_propuesta: {
        Args: {
          p_ejercicio: number
          p_estamento: string
          p_nodo: string
          p_periodo: number
        }
        Returns: number
      }
      es_administrador: { Args: { p_entidad: string }; Returns: boolean }
      es_de_entidad: { Args: { p_entidad: string }; Returns: boolean }
      es_integrante: { Args: { p_nodo: string }; Returns: boolean }
      fraccionar_turno: {
        Args: {
          p_forzar?: boolean
          p_motivo?: string
          p_tramos: Json
          p_turno: string
        }
        Returns: string[]
      }
      generar_cuadrante: {
        Args: {
          p_desde: string
          p_estamento: string
          p_hasta: string
          p_nodo: string
        }
        Returns: Json
      }
      hook_antes_de_crear_usuario: { Args: { event: Json }; Returns: Json }
      horas_por_clase: {
        Args: {
          p_desde: string
          p_estados?: string[]
          p_hasta: string
          p_nodo: string
        }
        Returns: {
          clase: string
          importe: number
          minutos: number
          moneda: string
          persona_id: string
          tipo_turno_id: string
          turnos: number
        }[]
      }
      importar_turnos: {
        Args: {
          p_dias: Json
          p_estamento: string
          p_formato?: Json
          p_nodo: string
          p_nombres?: Json
        }
        Returns: Json
      }
      invitar_persona: {
        Args: {
          p_apellidos: string
          p_correo: string
          p_desde?: string
          p_estamento: string
          p_jornada_minutos?: number
          p_jornada_periodo?: string
          p_nodo: string
          p_nombre: string
        }
        Returns: string
      }
      justificar_exceso: {
        Args: { p_motivo: string; p_turno: string }
        Returns: undefined
      }
      liberar_turno: {
        Args: { p_criterio?: string; p_turno: string }
        Returns: string
      }
      marcar_realizados: { Args: Record<PropertyKey, never>; Returns: number }
      materializar_ciclos: {
        Args: {
          p_desde: string
          p_estamento: string
          p_hasta: string
          p_nodo: string
        }
        Returns: number
      }
      materializar_fijos: {
        Args: {
          p_desde: string
          p_estamento: string
          p_hasta: string
          p_nodo: string
        }
        Returns: Json
      }
      mi_persona: { Args: { p_entidad: string }; Returns: string }
      mis_perfiles: {
        Args: Record<PropertyKey, never>
        Returns: {
          altura: number
          centro: string
          clave: string
          entidad_id: string
          escalon: string
          estamento: string
          estamento_id: string
          nodo_id: string
          persona_id: string
          tipo: string
          unidad: string
          zona: string
        }[]
      }
      mis_personas: { Args: Record<PropertyKey, never>; Returns: string[] }
      modificar_turno: {
        Args: {
          p_fin: string
          p_forzar?: boolean
          p_inicio: string
          p_motivo?: string
          p_persona: string
          p_turno: string
        }
        Returns: undefined
      }
      mover_turno: {
        Args: {
          p_fecha: string
          p_forzar?: boolean
          p_motivo?: string
          p_turno: string
        }
        Returns: undefined
      }
      no_disponibles: {
        Args: { p_desde: string; p_hasta: string; p_nodo: string }
        Returns: {
          fin: string
          inicio: string
          persona_id: string
        }[]
      }
      nodos_de_mi_equipo: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      objetivo_minutos: {
        Args: { p_ejercicio: number; p_persona: string }
        Returns: number
      }
      pedir_ausencia: {
        Args: {
          p_detalle?: string
          p_entidad: string
          p_fin: string
          p_inicio: string
          p_tipo: string
        }
        Returns: string
      }
      permutar_turnos: {
        Args: {
          p_a: string
          p_b: string
          p_forzar?: boolean
          p_motivo?: string
        }
        Returns: undefined
      }
      proponer_ajuste_horas: {
        Args: {
          p_fin: string
          p_inicio: string
          p_mensaje?: string
          p_turno: string
        }
        Returns: string
      }
      proponer_festivos: {
        Args: {
          p_anio: number
          p_festivos: Json
          p_fuente: string
          p_nodo: string
        }
        Returns: number
      }
      proponer_fraccionamiento: {
        Args: { p_mensaje?: string; p_tramos: Json; p_turno: string }
        Returns: string
      }
      proponer_permuta: {
        Args: { p_mensaje?: string; p_mi_turno: string; p_su_turno: string }
        Returns: string
      }
      proponer_traspaso: {
        Args: { p_mensaje?: string; p_persona: string; p_turno: string }
        Returns: string
      }
      publicar_turnos: {
        Args: {
          p_desde: string
          p_estamento: string
          p_forzar?: boolean
          p_hasta: string
          p_motivo?: string
          p_nodo: string
        }
        Returns: number
      }
      puede: {
        Args: { p_capacidad: string; p_estamento: string; p_nodo: string }
        Returns: boolean
      }
      puede_algo: {
        Args: { p_capacidad: string; p_nodo: string }
        Returns: boolean
      }
      quitar_turno: { Args: { p_turno: string }; Returns: number }
      reasignar_turno: {
        Args: {
          p_forzar?: boolean
          p_motivo?: string
          p_persona: string
          p_turno: string
        }
        Returns: undefined
      }
      registrar_ausencia: {
        Args: {
          p_detalle?: string
          p_fin: string
          p_inicio: string
          p_persona: string
          p_tipo: string
        }
        Returns: string[]
      }
      reparto_guardias: {
        Args: {
          p_desde: string
          p_estamento: string
          p_hasta: string
          p_nodo: string
        }
        Returns: {
          domingos: number
          festivos: number
          guardias: number
          persona_id: string
          sabados: number
          viernes: number
        }[]
      }
      resolver_ausencia: {
        Args: { p_aprueba: boolean; p_ausencia: string }
        Returns: string[]
      }
      resolver_solicitud: {
        Args: {
          p_aprueba: boolean
          p_forzar?: boolean
          p_motivo?: string
          p_solicitud: string
        }
        Returns: string
      }
      responder_solicitud: {
        Args: { p_acepta: boolean; p_mensaje?: string; p_solicitud: string }
        Returns: string
      }
      revisar_turnos: {
        Args: { p_turnos: string[] }
        Returns: {
          clave: string
          compensable: boolean
          detalle: string
          dureza: string
          minutos_faltantes: number
          persona_id: string
          regla_id: string
          turno_id: string
        }[]
      }
      simular_solicitud: { Args: { p_solicitud: string }; Returns: Json }
      sugerir_reemplazos: {
        Args: { p_turno: string }
        Returns: {
          apellidos: string
          avisos: Json
          bloqueado: boolean
          minutos_ejercicio: number
          nombre: string
          persona_id: string
        }[]
      }
      tareas_periodicas: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      turnos_por_cambiar: {
        Args: { p_desde: string; p_hasta: string; p_nodo: string }
        Returns: {
          fin: string
          inicio: string
          persona_id: string
          turno_id: string
        }[]
      }
      validar_mes: {
        Args: {
          p_ejercicio: number
          p_estamento: string
          p_nodo: string
          p_periodo: number
        }
        Returns: string
      }
      vincular_cuenta: { Args: Record<PropertyKey, never>; Returns: number }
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
