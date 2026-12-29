pub mod connection;
pub mod migrate;

#[cfg(test)]
pub mod testing {
    use sqlx::SqlitePool;

    /// A migrated, empty database. Keep the directory alive during the test.
    pub async fn test_pool() -> (tempfile::TempDir, SqlitePool) {
        let dir = tempfile::tempdir().unwrap();
        let pool = super::connection::create(&dir.path().join("test.db"))
            .await
            .unwrap();
        super::migrate::migrate(&pool).await.unwrap();
        (dir, pool)
    }
}
