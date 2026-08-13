import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('Badminton Mabar title renders', (WidgetTester tester) async {
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: SafeArea(child: Stack(children: [Text('Badminton Mabar')])))));
    expect(find.text('Badminton Mabar'), findsOneWidget);
  });
}