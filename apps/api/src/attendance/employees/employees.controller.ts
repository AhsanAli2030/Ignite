import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { EmployeesService } from './employees.service';
import { CreateEmployeeDto, QueryEmployeeDto, UpdateEmployeeDto } from './dto/employee.dto';

// Class-level @Roles('ADMIN') — the global RolesGuard enforces it; authentication is global too.
@Roles('ADMIN')
@Controller('attendance/employees')
export class EmployeesController {
  constructor(private employees: EmployeesService) {}

  @Get() list(@Query() query: QueryEmployeeDto) { return this.employees.list(query); }

  @Get('options') options() { return this.employees.options(); }

  @Get('available-users') availableUsers() { return this.employees.findAvailableUsers(); }

  @Post() create(@Body() dto: CreateEmployeeDto) { return this.employees.create(dto); }

  @Patch(':id') update(@Param('id') id: string, @Body() dto: UpdateEmployeeDto) { return this.employees.update(id, dto); }

  @Delete(':id') @HttpCode(204) remove(@Param('id') id: string) { return this.employees.remove(id); }
}
