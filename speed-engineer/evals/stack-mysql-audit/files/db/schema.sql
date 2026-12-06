-- MySQL 8.0, InnoDB
create table customers (
  id bigint unsigned auto_increment primary key,
  email varchar(255) not null,
  name varchar(255) not null,
  created_at datetime not null default current_timestamp
) engine=InnoDB;

create table tickets (
  id bigint unsigned auto_increment primary key,
  customer_id bigint unsigned not null,
  status enum('open','pending','closed') not null default 'open',
  subject varchar(255) not null,
  body text not null,
  created_at datetime not null default current_timestamp,
  constraint fk_tickets_customer foreign key (customer_id) references customers(id)
) engine=InnoDB;

create table ticket_messages (
  id bigint unsigned auto_increment primary key,
  ticket_id bigint unsigned not null,
  body text not null,
  created_at datetime not null default current_timestamp,
  constraint fk_messages_ticket foreign key (ticket_id) references tickets(id)
) engine=InnoDB;
-- production: ~2M tickets, ~9M messages, ~300k customers
