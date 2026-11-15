// Database and server settings.
// Local development reads them from config.json (gitignored, see README). A deployed server has no
// config.json, so every value can also be given as an environment variable, which takes priority.
let file = {};
try {
  file = require('./config.json');
} catch (err) {
  if (err.code !== 'MODULE_NOT_FOUND') throw err;
}

module.exports = {
  rds_host: process.env.RDS_HOST ?? file.rds_host,
  rds_port: process.env.RDS_PORT ?? file.rds_port,
  rds_user: process.env.RDS_USER ?? file.rds_user,
  rds_password: process.env.RDS_PASSWORD ?? file.rds_password,
  rds_db: process.env.RDS_DB ?? file.rds_db,
  server_host: process.env.HOST ?? file.server_host ?? 'localhost',
  // Hosting platforms tell the server which port to listen on through PORT
  server_port: process.env.PORT ?? file.server_port ?? 8080,
  statement_timeout_ms: process.env.STATEMENT_TIMEOUT_MS ?? file.statement_timeout_ms,
};
