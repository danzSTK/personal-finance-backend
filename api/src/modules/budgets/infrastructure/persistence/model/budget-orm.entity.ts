import { CategoryOrmEntity } from '@/modules/categories/infrastructure/persistence/model/category.entity';
import { UserOrmEntity } from '@/modules/users/infrastructure/persistence/user-orm-entity';
import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

@Entity('budgets')
@Unique('UQ_budgets_user_category_month', ['user_id', 'category_id', 'year_month'])
@Index('idx_budgets_user_month', ['user_id', 'year_month'])
@Index('idx_budgets_category_user_month', ['category_id', 'user_id', 'year_month'])
@Check('CHK_budgets_limit_cents', `"limit_cents" > 0`)
@Check('CHK_budgets_year_month', `"year_month" ~ '^[1-9][0-9]{3}-(0[1-9]|1[0-2])$'`)
export class BudgetOrmEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column('uuid')
  user_id!: string;

  @Column('uuid')
  category_id!: string;

  @Column({ type: 'varchar', length: 7 })
  year_month!: string;

  @Column({ type: 'bigint' })
  limit_cents!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at!: Date;

  @ManyToOne(() => UserOrmEntity, user => user.budgets, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'FK_budgets_user',
  })
  user!: UserOrmEntity;

  @ManyToOne(() => CategoryOrmEntity, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'category_id',
    foreignKeyConstraintName: 'FK_budgets_category',
  })
  category!: CategoryOrmEntity;
}
