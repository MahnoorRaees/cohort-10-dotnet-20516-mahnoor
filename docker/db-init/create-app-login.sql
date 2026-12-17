-- Creates the API's own database login, so the API never connects as 'sa'.
-- Run by the db-init service on every `docker compose up`; safe to run again.
-- $(APP_DB_PASSWORD) is a sqlcmd variable taken from the environment, never written to disk.
:on error exit
SET NOCOUNT ON;

IF DB_ID(N'TaskManagementDb') IS NULL
    CREATE DATABASE [TaskManagementDb];
GO

-- Creating the login once and resetting its password on every start keeps it in step with .env.
IF SUSER_ID(N'taskora_app') IS NULL
    CREATE LOGIN [taskora_app] WITH PASSWORD = N'$(APP_DB_PASSWORD)',
        DEFAULT_DATABASE = [TaskManagementDb], CHECK_POLICY = ON, CHECK_EXPIRATION = OFF;
ELSE
    ALTER LOGIN [taskora_app] WITH PASSWORD = N'$(APP_DB_PASSWORD)';
GO

USE [TaskManagementDb];

IF DATABASE_PRINCIPAL_ID(N'taskora_app') IS NULL
    CREATE USER [taskora_app] FOR LOGIN [taskora_app];

-- Read and write data, and change the schema (EF Core migrations on startup).
-- Nothing at server level, and no access to any other database.
ALTER ROLE db_datareader ADD MEMBER [taskora_app];
ALTER ROLE db_datawriter ADD MEMBER [taskora_app];
ALTER ROLE db_ddladmin ADD MEMBER [taskora_app];
GO
