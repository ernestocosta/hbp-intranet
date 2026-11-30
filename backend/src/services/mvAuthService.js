import oracledb from "oracledb";

// ============================================================
// Autenticação de usuários do MV (Soul MV / Oracle) — mesma lógica do sistema Farmácia.
// Credenciais SOMENTE via .env (nunca valores padrão no código).
// ============================================================

const ORACLE_HOST = process.env.ORACLE_MV_HOST;
const ORACLE_PORT = process.env.ORACLE_MV_PORT || "1521";
const ORACLE_SERVICE = process.env.ORACLE_MV_SERVICE;
const ORACLE_USER = process.env.ORACLE_MV_USER;
const ORACLE_PASS = process.env.ORACLE_MV_PASSWORD;

let oraclePool;

export function isMvConfigured() {
  return Boolean(ORACLE_HOST && ORACLE_SERVICE && ORACLE_USER && ORACLE_PASS);
}

async function getOraclePool() {
  if (oraclePool) return oraclePool;

  if (!isMvConfigured()) {
    throw new Error("Integração MV não configurada (ORACLE_MV_* ausentes no .env)");
  }

  oraclePool = await oracledb.createPool({
    connectString: `${ORACLE_HOST}:${ORACLE_PORT}/${ORACLE_SERVICE}`,
    user: ORACLE_USER,
    password: ORACLE_PASS,
    poolMin: 0,
    poolMax: 4,
    poolIncrement: 1,
  });

  return oraclePool;
}

/**
 * Valida usuário e senha no MV.
 * Retorna { cdUsuario, nome, email } se válido, ou null se inválido.
 * Lança erro se o Oracle estiver indisponível.
 */
export async function validarMV(cdUsuario, senha) {
  const usuario = String(cdUsuario || "").trim().toUpperCase().replace(/[^A-Z0-9_]/g, "");
  const pass = String(senha || "");
  if (!usuario || usuario.length > 30 || !pass) return null;

  const pool = await getOraclePool();
  let conn;

  try {
    conn = await pool.getConnection();

    // Mesmo formato usado no sistema Farmácia
    const raw = (usuario + pass.toUpperCase()).substring(0, 30).padEnd(30, "K");

    // Mesma validação do sistema Farmácia (DBASGU.CRIPTO_DESCRIPTO)
    const result = await conn.execute(
      `
      SELECT
        U.CD_USUARIO,
        U.NM_USUARIO,
        U.DS_EMAIL,
        CASE
          WHEN DBASGU.CRIPTO_DESCRIPTO(:rawparam, 'SMVCRIPTOS') = U.CD_SENHA
          THEN 'S'
          ELSE 'N'
        END AS SENHA_OK
      FROM DBASGU.USUARIOS U
      WHERE U.CD_USUARIO = :cdusuario
      `,
      { rawparam: raw, cdusuario: usuario },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    const row = result.rows?.[0];
    if (!row || row.SENHA_OK !== "S") return null;

    return {
      cdUsuario: row.CD_USUARIO,
      nome: row.NM_USUARIO || row.CD_USUARIO,
      email: row.DS_EMAIL || "",
    };
  } finally {
    if (conn) {
      try {
        await conn.close();
      } catch {
        /* ignora */
      }
    }
  }
}
