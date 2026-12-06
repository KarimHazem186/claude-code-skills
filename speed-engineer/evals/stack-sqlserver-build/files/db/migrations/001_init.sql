-- SQL Server 2022
create table dbo.Accounts (
  Id int identity primary key,
  Name nvarchar(200) not null
);
create table dbo.Contacts (
  Id int identity primary key,
  AccountId int not null references dbo.Accounts(Id),
  FullName nvarchar(200) not null,
  Email nvarchar(320) not null
);
